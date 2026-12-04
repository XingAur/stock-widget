use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{OnceLock, RwLock},
};

use crate::codes::{parse_f64, parse_i64, parse_tencent_lines};
use crate::http::{fetch_text, fetch_text_gbk};
use crate::models::{
    KlinePoint, MinutePoint, UsExtendedQuote, UsKlinePayload, UsStockQuote, UsStockSearchResult,
};
use crate::paths::AppResult;

static FULL_CODE_CACHE: OnceLock<RwLock<HashMap<String, String>>> = OnceLock::new();

fn full_code_store() -> &'static RwLock<HashMap<String, String>> {
    FULL_CODE_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

pub fn normalize_us_ticker(raw: &str) -> Option<String> {
    let stripped = raw
        .trim()
        .strip_prefix("us:")
        .or_else(|| raw.trim().strip_prefix("US:"))
        .unwrap_or(raw.trim());
    let full = stripped.to_ascii_uppercase();
    let clean = match full.rsplit_once('.') {
        Some((ticker, "OQ" | "N" | "AM")) => ticker,
        _ => &full,
    }
    .to_owned();
    if clean.len() > 24
        || !clean.split('.').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == b'-')
        })
    {
        return None;
    }
    Some(clean)
}

fn exchange_label_from_full_code(full_code: &str) -> &'static str {
    match full_code.rsplit_once('.').map(|(_, ext)| ext) {
        Some("OQ") => "NASDAQ",
        Some("N") => "NYSE",
        Some("AM") => "AMEX",
        _ => "US",
    }
}

fn decode_unicode_escapes(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\\' && chars.peek() == Some(&'u') {
            chars.next();
            let mut hex = String::with_capacity(4);
            for _ in 0..4 {
                if let Some(digit) = chars.next() {
                    hex.push(digit);
                }
            }
            if let Ok(code) = u32::from_str_radix(&hex, 16) {
                if let Some(decoded) = char::from_u32(code) {
                    output.push(decoded);
                    continue;
                }
            }
            output.push_str("\\u");
            output.push_str(&hex);
        } else {
            output.push(ch);
        }
    }
    output
}

pub fn parse_us_search_hint(text: &str) -> Vec<UsStockSearchResult> {
    let Some(start) = text.find('"') else {
        return Vec::new();
    };
    let Some(end) = text.rfind('"') else {
        return Vec::new();
    };
    if end <= start {
        return Vec::new();
    }
    let body = &text[start + 1..end];
    let mut results = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for item in body.split('^') {
        let parts: Vec<&str> = item.split('~').collect();
        if parts.len() < 5 || parts[0] != "us" {
            continue;
        }
        let full_code = parts[1].trim().to_ascii_uppercase();
        let Some(code) = normalize_us_ticker(&full_code) else {
            continue;
        };
        if !seen.insert(code.clone()) {
            continue;
        }
        let name = decode_unicode_escapes(parts[2].trim());
        let kind = parts[4].trim();
        let market = if kind.contains("ETF") {
            "US ETF"
        } else {
            exchange_label_from_full_code(&full_code)
        };
        if exchange_label_from_full_code(&full_code) != "US" {
            if let Ok(mut guard) = full_code_store().write() {
                guard.insert(code.clone(), full_code.clone());
            }
        }
        results.push(UsStockSearchResult {
            code,
            full_code,
            name,
            market: market.to_string(),
        });
    }
    results
}

pub fn parse_us_stock_from_parts(parts: &[&str], fallback_code: &str) -> Option<UsStockQuote> {
    if parts.len() < 46 {
        return None;
    }
    let name = parts.get(1)?.trim();
    let raw_full_code = parts.get(2).copied().unwrap_or(fallback_code).trim();
    let full_code = raw_full_code.to_ascii_uppercase();
    let code = normalize_us_ticker(&full_code).or_else(|| normalize_us_ticker(fallback_code))?;
    let price = parse_f64(parts.get(3).copied());
    if price <= 0.0 {
        return None;
    }
    let prev_close = parse_f64(parts.get(4).copied());
    let open = parse_f64(parts.get(5).copied());
    let time = parts
        .get(30)
        .copied()
        .unwrap_or_default()
        .trim()
        .to_string();
    let change = parse_f64(parts.get(31).copied());
    let change_percent = parse_f64(parts.get(32).copied());
    let high = parse_f64(parts.get(33).copied());
    let low = parse_f64(parts.get(34).copied());
    let volume = parse_i64(parts.get(36).copied());
    let amount = parse_f64(parts.get(37).copied());
    let turnover_rate = parse_f64(parts.get(38).copied());
    let total_market_cap = parse_f64(parts.get(45).copied());
    let english_name = parts
        .get(46)
        .copied()
        .unwrap_or_default()
        .trim()
        .to_string();
    let raw_asset_class = parts.get(56).copied().unwrap_or("GP").trim();
    let asset_class = if raw_asset_class.contains("ETF") {
        "ETF".to_string()
    } else {
        "STOCK".to_string()
    };
    let extended_price = parts
        .get(65)
        .and_then(|s| s.trim().parse::<f64>().ok())
        .filter(|v| v.is_finite() && *v > 0.0);

    if exchange_label_from_full_code(&full_code) != "US" {
        if let Ok(mut guard) = full_code_store().write() {
            guard.insert(code.clone(), full_code.clone());
        }
    }

    Some(UsStockQuote {
        code,
        full_code: full_code.clone(),
        name: if name.is_empty() {
            english_name.clone()
        } else {
            name.to_string()
        },
        english_name,
        exchange: exchange_label_from_full_code(&full_code).to_string(),
        asset_class,
        price,
        change,
        change_percent,
        high,
        low,
        open,
        prev_close,
        volume,
        amount,
        turnover_rate,
        total_market_cap,
        time,
        extended_price,
        extended: None,
    })
}

async fn resolve_full_code(code: &str) -> AppResult<String> {
    let ticker = normalize_us_ticker(code).ok_or_else(|| "无效的美股代码".to_string())?;
    if let Ok(guard) = full_code_store().read() {
        if let Some(full) = guard.get(&ticker) {
            return Ok(full.clone());
        }
    }
    let quotes = fetch_us_stocks(vec![ticker.clone()]).await?;
    if let Some(quote) = quotes.first() {
        if exchange_label_from_full_code(&quote.full_code) != "US" {
            return Ok(quote.full_code.clone());
        }
    }
    search_us_stocks(ticker.clone())
        .await?
        .into_iter()
        .find(|item| item.code == ticker && exchange_label_from_full_code(&item.full_code) != "US")
        .map(|item| item.full_code)
        .ok_or_else(|| format!("无法确定 {ticker} 的交易所代码"))
}

pub fn parse_us_minute_points(text: &str, key: &str) -> Vec<MinutePoint> {
    let Ok(json) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    let Some(rows) = json["data"][key]["data"]["data"].as_array() else {
        return Vec::new();
    };
    let mut points = Vec::new();
    let mut prev_vol = 0_i64;
    let mut cum_amount = 0.0_f64;
    let mut cum_vol = 0_i64;

    for row in rows {
        let Some(line) = row.as_str() else {
            continue;
        };
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 3 {
            continue;
        }
        let raw_time = fields[0];
        let time = if raw_time.len() == 4 {
            format!("{}:{}", &raw_time[0..2], &raw_time[2..4])
        } else {
            raw_time.to_string()
        };
        let price = fields[1].parse::<f64>().unwrap_or(0.0);
        let total_vol = fields[2].parse::<i64>().unwrap_or(0).max(0);
        if !price.is_finite() || price <= 0.0 {
            continue;
        }
        let delta_vol = total_vol.saturating_sub(prev_vol);
        prev_vol = total_vol;
        cum_amount += price * delta_vol as f64;
        cum_vol += delta_vol;
        let average_price = if cum_vol > 0 {
            ((cum_amount / cum_vol as f64) * 1000.0).round() / 1000.0
        } else {
            price
        };
        points.push(MinutePoint {
            time,
            price,
            volume: delta_vol,
            average_price,
        });
    }
    points
}

pub fn parse_us_kline_payload(text: &str, key: &str, period: &str) -> UsKlinePayload {
    let Ok(json) = serde_json::from_str::<Value>(text) else {
        return UsKlinePayload {
            points: Vec::new(),
            extended: None,
        };
    };
    let node = &json["data"][key];
    let fallback_key = format!("qfq{period}");
    let rows = node
        .get(period)
        .and_then(Value::as_array)
        .or_else(|| node.get(&fallback_key).and_then(Value::as_array));

    let points = rows
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let fields = row.as_array()?;
            Some(KlinePoint {
                time: fields.first()?.as_str()?.to_string(),
                open: fields.get(1)?.as_str()?.parse::<f64>().ok()?,
                close: fields.get(2)?.as_str()?.parse::<f64>().ok()?,
                high: fields.get(3)?.as_str()?.parse::<f64>().ok()?,
                low: fields.get(4)?.as_str()?.parse::<f64>().ok()?,
                volume: fields.get(5)?.as_str()?.parse::<f64>().ok()? as i64,
                turnover_rate: None,
            })
        })
        .collect();

    let pandata = &node["pandata"];
    let extended = pandata
        .get("last")
        .and_then(Value::as_str)
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|v| v.is_finite() && *v > 0.0)
        .map(|price| UsExtendedQuote {
            price,
            change: pandata["netchange"]
                .as_str()
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0),
            change_percent: pandata["pct"]
                .as_str()
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0),
            tag: pandata["tag"].as_str().unwrap_or("").to_string(),
            time: pandata["time"].as_str().unwrap_or("").to_string(),
        });

    UsKlinePayload { points, extended }
}

#[tauri::command]
pub async fn search_us_stocks(keyword: String) -> AppResult<Vec<UsStockSearchResult>> {
    let trimmed = keyword.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let encoded: String = trimmed
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect();
    let url = format!("https://smartbox.gtimg.cn/s3/?v=2&q={encoded}&t=us");
    let text = fetch_text(&url, None).await?;
    Ok(parse_us_search_hint(&text))
}

#[tauri::command]
pub async fn fetch_us_stocks(codes: Vec<String>) -> AppResult<Vec<UsStockQuote>> {
    let tickers: Vec<String> = codes
        .iter()
        .filter_map(|code| normalize_us_ticker(code))
        .collect();
    if tickers.is_empty() {
        return Ok(Vec::new());
    }
    let query_codes: Vec<String> = tickers.iter().map(|t| format!("us{t}")).collect();
    let url = format!("https://qt.gtimg.cn/q={}", query_codes.join(","));
    let text = fetch_text_gbk(&url, None).await?;
    Ok(parse_tencent_lines(&text, |code, payload| {
        let parts: Vec<&str> = payload.split('~').collect();
        let fallback = code.strip_prefix("us").unwrap_or(code);
        parse_us_stock_from_parts(&parts, fallback)
    }))
}

#[tauri::command]
pub async fn fetch_us_minute(code: String) -> AppResult<Vec<MinutePoint>> {
    let full_code = resolve_full_code(&code).await?;
    let key = format!("us{full_code}");
    let url = format!("https://web.ifzq.gtimg.cn/appstock/app/UsMinute/query?code={key}");
    let text = fetch_text(&url, None).await?;
    Ok(parse_us_minute_points(&text, &key))
}

#[tauri::command]
pub async fn fetch_us_kline(code: String, ktype: String) -> AppResult<UsKlinePayload> {
    let full_code = resolve_full_code(&code).await?;
    let period = match ktype.as_str() {
        "week" => "week",
        "month" => "month",
        _ => "day",
    };
    let key = format!("us{full_code}");
    let url = format!(
        "https://web.ifzq.gtimg.cn/appstock/app/usfqkline/get?param={key},{period},,,120,qfq"
    );
    let text = fetch_text(&url, None).await?;
    Ok(parse_us_kline_payload(&text, &key, period))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_share_classes_during_search_and_normalization() {
        let result = parse_us_search_hint(r#"v_hint="us~brk.a.n~A~a~GP^us~brk.b.n~B~b~GP""#);
        assert_eq!(
            result.iter().map(|r| r.code.as_str()).collect::<Vec<_>>(),
            ["BRK.A", "BRK.B"]
        );
        assert_eq!(normalize_us_ticker("BRK.B").as_deref(), Some("BRK.B"));
    }

    #[test]
    fn parses_us_search_and_quote() {
        let hint = r#"v_hint="us~nvda.oq~\u82f1\u4f1f\u8fbe~ywd~GP^us~qqq.oq~\u7eb3\u6307100ETF~nz~GP-ETF""#;
        let items = parse_us_search_hint(hint);
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].code, "NVDA");
        assert_eq!(items[0].full_code, "NVDA.OQ");
        assert_eq!(items[0].name, "英伟达");
        assert_eq!(items[1].market, "US ETF");
    }

    #[test]
    fn parses_us_kline_and_extended_pandata() {
        let json = r#"{"code":0,"data":{"usNVDA.OQ":{"qfqday":[["2026-12-03","146.17","150.57","152.33","146.10","265504113.00"]],"pandata":{"last":"149.50","pct":"-0.71","netchange":"-1.07","time":"2026-12-03 20:01:00","tag":"after"}}}}"#;
        let payload = parse_us_kline_payload(json, "usNVDA.OQ", "day");
        assert_eq!(payload.points.len(), 1);
        assert_eq!(payload.points[0].close, 150.57);
        let ext = payload.extended.expect("extended quote");
        assert_eq!(ext.price, 149.50);
        assert_eq!(ext.tag, "after");
    }
}
