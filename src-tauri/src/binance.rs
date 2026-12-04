use serde_json::Value;
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use crate::http::fetch_overseas_text;
use crate::models::{
    CryptoKlinePoint, CryptoOrderBook, CryptoOrderLevel, CryptoQuote, CryptoSearchResult,
};
use crate::paths::AppResult;

const SPOT_BASES: &[&str] = &["https://api.binance.com", "https://data-api.binance.vision"];
const FUTURES_BASE: &str = "https://fapi.binance.com";
const CATALOG_TTL: Duration = Duration::from_secs(10 * 60);

#[derive(Clone, Debug)]
struct CatalogEntry {
    id: String,
    symbol: String,
    base_asset: String,
    quote_asset: String,
    market_type: &'static str,
}

type Catalog = HashMap<String, CatalogEntry>;
type CatalogCache = tokio::sync::Mutex<Option<(Instant, AppResult<Arc<Catalog>>)>>;
static SPOT_CATALOG: CatalogCache = tokio::sync::Mutex::const_new(None);
static FUTURES_CATALOG: CatalogCache = tokio::sync::Mutex::const_new(None);

pub fn parse_crypto_id(id: &str) -> Option<(&'static str, String)> {
    let trimmed = id.trim();
    if let Some(symbol) = trimmed.strip_prefix("bn-spot:") {
        let clean = sanitize_symbol(symbol)?;
        return Some(("spot", clean));
    }
    if let Some(symbol) = trimmed.strip_prefix("bn-um:") {
        let clean = sanitize_symbol(symbol)?;
        return Some(("um", clean));
    }
    sanitize_symbol(trimmed).map(|symbol| ("spot", symbol))
}

fn sanitize_symbol(raw: &str) -> Option<String> {
    let clean = raw.trim().to_ascii_uppercase();
    if !(2..=48).contains(&clean.len()) || !clean.chars().all(char::is_alphanumeric) {
        return None;
    }
    Some(clean)
}

fn parse_json_f64(value: &Value) -> f64 {
    if let Some(num) = value.as_f64() {
        return if num.is_finite() { num } else { 0.0 };
    }
    value
        .as_str()
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|num| num.is_finite())
        .unwrap_or(0.0)
}

fn format_unix_ms(ms: i64, include_date: bool) -> String {
    let secs = ms / 1000 + 8 * 3600;
    if secs <= 0 {
        return String::new();
    }
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hour = rem / 3600;
    let minute = (rem % 3600) / 60;
    let second = rem % 60;
    if !include_date {
        return format!("{hour:02}:{minute:02}:{second:02}");
    }
    let (year, month, day) = civil_from_days(days);
    format!("{year:04}-{month:02}-{day:02} {hour:02}:{minute:02}")
}

fn format_unix_date(ms: i64) -> String {
    let secs = ms / 1000 + 8 * 3600;
    if secs <= 0 {
        return String::new();
    }
    let (year, month, day) = civil_from_days(secs.div_euclid(86_400));
    format!("{year:04}-{month:02}-{day:02}")
}

fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + i64::from(m <= 2);
    (year, m as u32, d as u32)
}

fn now_hms() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    format_unix_ms(ms, false)
}

async fn fetch_spot_with_fallback(path: &str) -> AppResult<String> {
    let mut last_error = String::new();
    for base in SPOT_BASES {
        let url = format!("{base}{path}");
        match fetch_overseas_text(&url).await {
            Ok(text) => return Ok(text),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

fn parse_binance_ticker_list(text: &str, catalog: &Catalog) -> Vec<CryptoQuote> {
    let Ok(json) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    let rows = if let Some(arr) = json.as_array() {
        arr.clone()
    } else if json.is_object() {
        vec![json]
    } else {
        return Vec::new();
    };

    rows.iter()
        .filter_map(|row| {
            let symbol = row["symbol"].as_str()?.trim().to_ascii_uppercase();
            if symbol.is_empty() {
                return None;
            }
            let price = parse_json_f64(&row["lastPrice"]);
            if price <= 0.0 {
                return None;
            }
            let entry = catalog.get(&symbol)?;
            let close_time = row["closeTime"].as_i64().unwrap_or(0);
            Some(CryptoQuote {
                id: entry.id.clone(),
                symbol,
                base_asset: entry.base_asset.clone(),
                quote_asset: entry.quote_asset.clone(),
                market_type: entry.market_type.to_string(),
                price,
                change: parse_json_f64(&row["priceChange"]),
                change_percent: parse_json_f64(&row["priceChangePercent"]),
                high_24h: parse_json_f64(&row["highPrice"]),
                low_24h: parse_json_f64(&row["lowPrice"]),
                volume_24h: parse_json_f64(&row["volume"]),
                quote_volume_24h: parse_json_f64(&row["quoteVolume"]),
                mark_price: None,
                index_price: None,
                funding_rate: None,
                next_funding_time: None,
                time: if close_time > 0 {
                    format_unix_ms(close_time, false)
                } else {
                    now_hms()
                },
            })
        })
        .collect()
}

pub fn parse_premium_index_map(text: &str) -> HashMap<String, (f64, f64, f64, i64)> {
    let Ok(json) = serde_json::from_str::<Value>(text) else {
        return HashMap::new();
    };
    let rows = if let Some(arr) = json.as_array() {
        arr.clone()
    } else if json.is_object() {
        vec![json]
    } else {
        return HashMap::new();
    };

    let mut map = HashMap::new();
    for row in rows {
        let Some(symbol) = row["symbol"].as_str() else {
            continue;
        };
        let mark_price = parse_json_f64(&row["markPrice"]);
        let index_price = parse_json_f64(&row["indexPrice"]);
        let funding_rate = parse_json_f64(&row["lastFundingRate"]);
        let next_funding_time = row["nextFundingTime"].as_i64().unwrap_or(0);
        map.insert(
            symbol.to_ascii_uppercase(),
            (mark_price, index_price, funding_rate, next_funding_time),
        );
    }
    map
}

pub fn parse_binance_klines(text: &str, interval: &str) -> Vec<CryptoKlinePoint> {
    let Ok(Value::Array(rows)) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    let daily = matches!(interval, "1d" | "3d" | "1w" | "1M");
    rows.iter()
        .filter_map(|row| {
            let fields = row.as_array()?;
            let open_time = fields.first()?.as_i64()?;
            let open = parse_json_f64(fields.get(1)?);
            let high = parse_json_f64(fields.get(2)?);
            let low = parse_json_f64(fields.get(3)?);
            let close = parse_json_f64(fields.get(4)?);
            let volume = parse_json_f64(fields.get(5)?);
            if open <= 0.0 || close <= 0.0 {
                return None;
            }
            Some(CryptoKlinePoint {
                time: if daily {
                    format_unix_date(open_time)
                } else {
                    format_unix_ms(open_time, true)
                },
                open,
                close,
                high,
                low,
                volume,
            })
        })
        .collect()
}

pub fn parse_binance_depth(text: &str) -> CryptoOrderBook {
    let Ok(json) = serde_json::from_str::<Value>(text) else {
        return CryptoOrderBook {
            bids: Vec::new(),
            asks: Vec::new(),
        };
    };
    let parse_side = |key: &str| -> Vec<CryptoOrderLevel> {
        json[key]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|row| {
                let pair = row.as_array()?;
                let price = parse_json_f64(pair.first()?);
                let quantity = parse_json_f64(pair.get(1)?);
                (price > 0.0).then_some(CryptoOrderLevel { price, quantity })
            })
            .collect()
    };
    CryptoOrderBook {
        bids: parse_side("bids"),
        asks: parse_side("asks"),
    }
}

fn parse_exchange_info(text: &str, market: &'static str) -> AppResult<Catalog> {
    let data: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    let rows = data["symbols"].as_array().ok_or("币安未返回交易对目录")?;
    let mut entries = HashMap::new();
    for row in rows {
        if row["status"] != "TRADING"
            || (market == "spot" && row["isSpotTradingAllowed"] == false)
            || (market == "um" && row["contractType"] != "PERPETUAL")
        {
            continue;
        }
        let (Some(symbol), Some(base), Some(quote)) = (
            row["symbol"].as_str().and_then(sanitize_symbol),
            row["baseAsset"].as_str(),
            row["quoteAsset"].as_str(),
        ) else {
            continue;
        };
        if base.is_empty() || quote.is_empty() {
            continue;
        }
        entries.insert(
            symbol.clone(),
            CatalogEntry {
                id: format!("bn-{market}:{symbol}"),
                symbol,
                base_asset: base.into(),
                quote_asset: quote.into(),
                market_type: market,
            },
        );
    }
    Ok(entries)
}

async fn market_catalog(market: &'static str) -> AppResult<Arc<Catalog>> {
    // 每个市场单独缓存并合并并发加载；合约服务故障时现货仍可更新。
    let cache = if market == "spot" {
        &SPOT_CATALOG
    } else {
        &FUTURES_CATALOG
    };
    let mut snapshot = cache.lock().await;
    if let Some((expires, result)) = snapshot.as_ref() {
        if Instant::now() < *expires {
            return result.clone();
        }
    }
    let response = if market == "spot" {
        fetch_spot_with_fallback("/api/v3/exchangeInfo").await
    } else {
        fetch_overseas_text(&format!("{FUTURES_BASE}/fapi/v1/exchangeInfo")).await
    };
    let fresh = response
        .and_then(|text| parse_exchange_info(&text, market))
        .map(Arc::new);
    let ttl = if fresh.is_ok() {
        CATALOG_TTL
    } else {
        Duration::from_secs(15)
    };
    let result = fresh.or_else(|err| match snapshot.as_ref() {
        Some((_, Ok(previous))) => Ok(previous.clone()),
        _ => Err(err),
    });
    *snapshot = Some((Instant::now() + ttl, result.clone()));
    result
}

fn resolve_catalog_symbol(
    catalog: &Catalog,
    symbol: String,
    allow_base: bool,
) -> AppResult<String> {
    if catalog.contains_key(&symbol) {
        return Ok(symbol);
    }
    if allow_base {
        let pair = format!("{symbol}USDT");
        if catalog
            .get(&pair)
            .is_some_and(|entry| entry.base_asset == symbol && entry.quote_asset == "USDT")
        {
            return Ok(pair);
        }
    }
    Err(format!("{symbol} 不在该市场的可交易目录中"))
}

async fn listed_symbol(id: &str) -> AppResult<(&'static str, String)> {
    let (market, symbol) = parse_crypto_id(id).ok_or("无效的币安交易对 ID")?;
    let catalog = market_catalog(market).await?;
    let symbol = resolve_catalog_symbol(&catalog, symbol, !id.contains(':'))?;
    Ok((market, symbol))
}

fn to_search_result(entry: &CatalogEntry) -> CryptoSearchResult {
    let name = if entry.market_type == "um" {
        format!("{} 永续", entry.symbol)
    } else {
        format!("{}/{}", entry.base_asset, entry.quote_asset)
    };
    CryptoSearchResult {
        id: entry.id.clone(),
        symbol: entry.symbol.clone(),
        name,
        market_type: entry.market_type.to_string(),
        base_asset: entry.base_asset.clone(),
        quote_asset: entry.quote_asset.clone(),
    }
}

#[tauri::command]
pub async fn search_crypto(
    keyword: String,
    markets: Vec<String>,
) -> AppResult<Vec<CryptoSearchResult>> {
    let needle = keyword
        .trim()
        .to_ascii_uppercase()
        .replace(['/', '-', '_', ' '], "");
    if needle.is_empty() {
        return Ok(Vec::new());
    }

    let load = |market: &'static str| {
        let enabled = markets.iter().any(|selected| selected == market);
        async move {
            if enabled {
                Some(market_catalog(market).await)
            } else {
                None
            }
        }
    };
    let (spot, futures) = tokio::join!(load("spot"), load("um"));
    let mut catalogs = Vec::new();
    let mut errors = Vec::new();
    for result in [spot, futures].into_iter().flatten() {
        match result {
            Ok(catalog) => catalogs.push(catalog),
            Err(error) => errors.push(error),
        }
    }
    if catalogs.is_empty() && !errors.is_empty() {
        return Err(errors.join("；"));
    }
    let mut matches: Vec<(&CatalogEntry, u8)> = catalogs
        .iter()
        .flat_map(|c| c.values())
        .filter_map(|entry| {
            let exact_base = entry.base_asset == needle;
            let exact_symbol = entry.symbol == needle;
            let starts = entry.base_asset.starts_with(&needle) || entry.symbol.starts_with(&needle);
            let contains = entry.symbol.contains(&needle);
            let rank = if exact_base && entry.quote_asset == "USDT" {
                0
            } else if exact_symbol {
                1
            } else if exact_base {
                2
            } else if starts && entry.quote_asset == "USDT" {
                3
            } else if starts {
                4
            } else if contains && entry.quote_asset == "USDT" {
                5
            } else if contains {
                6
            } else {
                return None;
            };
            Some((entry, rank))
        })
        .collect();

    matches.sort_by(|(left, left_rank), (right, right_rank)| {
        left_rank
            .cmp(right_rank)
            .then_with(|| left.base_asset.cmp(&right.base_asset))
            .then_with(|| left.quote_asset.cmp(&right.quote_asset))
            .then_with(|| left.market_type.cmp(right.market_type))
    });

    Ok(matches
        .into_iter()
        .take(12)
        .map(|(entry, _)| to_search_result(entry))
        .collect())
}

#[tauri::command]
pub async fn fetch_crypto_quotes(ids: Vec<String>) -> AppResult<Vec<CryptoQuote>> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }

    let mut spot_symbols = Vec::new();
    let mut um_symbols = Vec::new();
    let mut ordered_ids = Vec::new();

    let mut errors = Vec::new();
    for id in &ids {
        let (market, symbol) = if id.contains(':') {
            let Some(parsed) = parse_crypto_id(id) else {
                continue;
            };
            parsed
        } else {
            match listed_symbol(id).await {
                Ok(parsed) => parsed,
                Err(error) => {
                    errors.push(error);
                    continue;
                }
            }
        };
        ordered_ids.push(format!("bn-{market}:{symbol}"));
        let symbols = if market == "um" {
            &mut um_symbols
        } else {
            &mut spot_symbols
        };
        if !symbols.contains(&symbol) {
            symbols.push(symbol);
        }
    }

    let spot_future = async {
        if spot_symbols.is_empty() {
            return Ok(Vec::new());
        }
        let catalog = market_catalog("spot").await?;
        spot_symbols.retain(|symbol| catalog.contains_key(symbol));
        if spot_symbols.is_empty() {
            return Ok(Vec::new());
        }
        let encoded = serde_json::to_string(&spot_symbols).map_err(|e| e.to_string())?;
        let query = encoded
            .replace('[', "%5B")
            .replace(']', "%5D")
            .replace('"', "%22")
            .replace(',', "%2C");
        let text =
            fetch_spot_with_fallback(&format!("/api/v3/ticker/24hr?symbols={query}")).await?;
        Ok::<Vec<CryptoQuote>, String>(parse_binance_ticker_list(&text, &catalog))
    };

    let um_future = async {
        if um_symbols.is_empty() {
            return Ok(Vec::new());
        }
        let catalog = market_catalog("um").await?;
        let futures_ticker_url = format!("{FUTURES_BASE}/fapi/v1/ticker/24hr");
        let futures_premium_url = format!("{FUTURES_BASE}/fapi/v1/premiumIndex");
        let (ticker_res, premium_res) = tokio::join!(
            fetch_overseas_text(&futures_ticker_url),
            fetch_overseas_text(&futures_premium_url)
        );
        let ticker_text = ticker_res?;
        let premium_map = premium_res
            .map(|text| parse_premium_index_map(&text))
            .unwrap_or_default();
        let wanted: std::collections::HashSet<&str> =
            um_symbols.iter().map(String::as_str).collect();
        let mut quotes = parse_binance_ticker_list(&ticker_text, &catalog)
            .into_iter()
            .filter(|q| wanted.contains(q.symbol.as_str()))
            .collect::<Vec<_>>();
        for quote in &mut quotes {
            if let Some((mark, index, funding, next_time)) = premium_map.get(&quote.symbol) {
                quote.mark_price = (*mark > 0.0).then_some(*mark);
                quote.index_price = (*index > 0.0).then_some(*index);
                quote.funding_rate = Some(*funding);
                quote.next_funding_time = (*next_time > 0).then_some(*next_time);
            }
        }
        Ok::<Vec<CryptoQuote>, String>(quotes)
    };

    let (spot_result, um_result) = tokio::join!(spot_future, um_future);
    let mut by_id: HashMap<String, CryptoQuote> = HashMap::new();

    match spot_result {
        Ok(list) => {
            for item in list {
                by_id.insert(item.id.clone(), item);
            }
        }
        Err(error) => errors.push(error),
    }
    match um_result {
        Ok(list) => {
            for item in list {
                by_id.insert(item.id.clone(), item);
            }
        }
        Err(error) => errors.push(error),
    }

    if by_id.is_empty() && !errors.is_empty() {
        return Err(errors.join("；"));
    }

    Ok(ordered_ids
        .into_iter()
        .filter_map(|id| by_id.get(&id).cloned())
        .collect())
}

#[tauri::command]
pub async fn fetch_crypto_klines(
    id: String,
    interval: String,
    limit: Option<u32>,
) -> AppResult<Vec<CryptoKlinePoint>> {
    let (market_type, symbol) = listed_symbol(&id).await?;
    let valid_interval = match interval.as_str() {
        "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d" => interval.as_str(),
        _ => "15m",
    };
    let count = limit.unwrap_or(100).clamp(10, 240);
    let text = if market_type == "um" {
        fetch_overseas_text(&format!(
            "{FUTURES_BASE}/fapi/v1/klines?symbol={symbol}&interval={valid_interval}&limit={count}"
        ))
        .await?
    } else {
        fetch_spot_with_fallback(&format!(
            "/api/v3/klines?symbol={symbol}&interval={valid_interval}&limit={count}"
        ))
        .await?
    };
    Ok(parse_binance_klines(&text, valid_interval))
}

#[tauri::command]
pub async fn fetch_crypto_depth(id: String) -> AppResult<CryptoOrderBook> {
    let (market_type, symbol) = listed_symbol(&id).await?;
    let text = if market_type == "um" {
        fetch_overseas_text(&format!(
            "{FUTURES_BASE}/fapi/v1/depth?symbol={symbol}&limit=5"
        ))
        .await?
    } else {
        fetch_spot_with_fallback(&format!("/api/v3/depth?symbol={symbol}&limit=5")).await?
    };
    Ok(parse_binance_depth(&text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_crypto_ids() {
        assert_eq!(
            parse_crypto_id("bn-spot:btcusdt"),
            Some(("spot", "BTCUSDT".to_string()))
        );
        assert_eq!(
            parse_crypto_id("bn-um:ethusdt"),
            Some(("um", "ETHUSDT".to_string()))
        );
        assert_eq!(parse_crypto_id("sol"), Some(("spot", "SOL".to_string())));
    }

    #[test]
    fn uses_exchange_assets_and_only_lists_active_perpetual_contracts() {
        let json = r#"{"symbols":[{"symbol":"BTCEUR","baseAsset":"BTC","quoteAsset":"EUR","status":"TRADING","isSpotTradingAllowed":true},{"symbol":"DEAD","baseAsset":"D","quoteAsset":"USD","status":"BREAK"}]}"#;
        let spot = parse_exchange_info(json, "spot").unwrap();
        assert_eq!(spot.len(), 1);
        assert_eq!(
            resolve_catalog_symbol(&spot, "BTCEUR".into(), true).unwrap(),
            "BTCEUR"
        );
        assert!(resolve_catalog_symbol(&spot, "BTC".into(), true).is_err());
        let quotes = parse_binance_ticker_list(
            r#"[{"symbol":"BTCEUR","lastPrice":"10"},{"symbol":"UNKNOWN","lastPrice":"10"}]"#,
            &spot,
        );
        assert_eq!(quotes.len(), 1);
        assert_eq!(quotes[0].quote_asset, "EUR");
        assert_eq!(quotes[0].base_asset, "BTC");
        let delivery = r#"{"symbols":[{"symbol":"BTCUSDT_261225","baseAsset":"BTC","quoteAsset":"USDT","status":"TRADING","contractType":"CURRENT_QUARTER"}]}"#;
        assert!(parse_exchange_info(delivery, "um").unwrap().is_empty());
    }

    #[test]
    fn parses_spot_and_futures_tickers_and_premium_index() {
        let ticker_json = r#"[{"symbol":"BTCUSDT","lastPrice":"95123.45","priceChange":"1234.5","priceChangePercent":"1.31","highPrice":"96000","lowPrice":"93500","volume":"12000.5","quoteVolume":"1140000000","closeTime":1764820800000}]"#;
        let catalog = parse_exchange_info(r#"{"symbols":[{"symbol":"BTCUSDT","baseAsset":"BTC","quoteAsset":"USDT","status":"TRADING","contractType":"PERPETUAL"}]}"#, "um").unwrap();
        assert_eq!(
            resolve_catalog_symbol(&catalog, "BTC".into(), true).unwrap(),
            "BTCUSDT"
        );
        assert!(resolve_catalog_symbol(&catalog, "BTC".into(), false).is_err());
        let quotes = parse_binance_ticker_list(ticker_json, &catalog);
        assert_eq!(quotes.len(), 1);
        assert_eq!(quotes[0].id, "bn-um:BTCUSDT");
        assert_eq!(quotes[0].base_asset, "BTC");
        assert_eq!(quotes[0].price, 95123.45);

        let premium_json = r#"[{"symbol":"BTCUSDT","markPrice":"95120.1","indexPrice":"95115.2","lastFundingRate":"0.0001","nextFundingTime":1764835200000}]"#;
        let premium = parse_premium_index_map(premium_json);
        let (mark, index, funding, next_ts) = premium["BTCUSDT"];
        assert_eq!(mark, 95120.1);
        assert_eq!(index, 95115.2);
        assert_eq!(funding, 0.0001);
        assert_eq!(next_ts, 1764835200000);
    }

    #[test]
    fn parses_binance_klines_and_depth() {
        let klines_json =
            r#"[[1764820800000,"94000.0","95200.0","93800.0","95100.0","123.45",1764821699999]]"#;
        let klines = parse_binance_klines(klines_json, "15m");
        assert_eq!(klines.len(), 1);
        assert_eq!(klines[0].close, 95100.0);
        assert_eq!(klines[0].volume, 123.45);

        let depth_json = r#"{"bids":[["95100.0","1.5"]],"asks":[["95101.0","2.25"]]}"#;
        let depth = parse_binance_depth(depth_json);
        assert_eq!(depth.bids.len(), 1);
        assert_eq!(depth.asks[0].quantity, 2.25);
    }
}
