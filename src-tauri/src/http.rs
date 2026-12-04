use reqwest::{header, Client, Proxy, RequestBuilder};
use std::{
    sync::{OnceLock, RwLock},
    time::Duration,
};

type HttpResult<T> = Result<T, String>;

pub(crate) const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
                         (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

static HTTP_CLIENT: OnceLock<HttpResult<Client>> = OnceLock::new();

#[derive(Clone, Debug)]
struct OverseasProxyState {
    mode: String,
    url: String,
    client: Option<Client>,
}

static OVERSEAS_CLIENT: OnceLock<RwLock<OverseasProxyState>> = OnceLock::new();

/// 国内行情共用直连客户端（A股、基金、更新检查与下载），禁用代理避免国内源被代理干扰。
pub(crate) fn http_client() -> HttpResult<&'static Client> {
    match HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .no_proxy()
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(12))
            .pool_idle_timeout(Duration::from_secs(90))
            .tcp_keepalive(Duration::from_secs(30))
            .build()
            .map_err(|error| format!("初始化 HTTP 客户端失败：{error}"))
    }) {
        Ok(client) => Ok(client),
        Err(error) => Err(error.clone()),
    }
}

fn build_overseas_client(mode: &str, proxy_url: &str) -> HttpResult<Client> {
    let mut builder = Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .pool_idle_timeout(Duration::from_secs(90))
        .tcp_keepalive(Duration::from_secs(30));

    match mode {
        "direct" => {
            builder = builder.no_proxy();
        }
        "custom" => {
            let trimmed = proxy_url.trim();
            if trimmed.is_empty() {
                return Err("自定义代理地址不能为空".to_string());
            }
            let proxy = Proxy::all(trimmed)
                .map_err(|error| format!("代理地址无效（{trimmed}）：{error}"))?;
            builder = builder.no_proxy().proxy(proxy);
        }
        _ => {
            // 默认 "system"：沿用 Windows 系统代理或环境变量（HTTP_PROXY / HTTPS_PROXY）
        }
    }

    builder
        .build()
        .map_err(|error| format!("初始化海外行情客户端失败：{error}"))
}

fn overseas_store() -> &'static RwLock<OverseasProxyState> {
    OVERSEAS_CLIENT.get_or_init(|| {
        RwLock::new(OverseasProxyState {
            mode: "system".to_string(),
            url: String::new(),
            client: build_overseas_client("system", "").ok(),
        })
    })
}

pub(crate) fn configure_overseas_proxy(mode: &str, proxy_url: &str) -> HttpResult<()> {
    let normalized_mode = match mode {
        "direct" | "custom" | "system" => mode,
        _ => "system",
    };
    let client = build_overseas_client(normalized_mode, proxy_url)?;
    let mut guard = overseas_store()
        .write()
        .map_err(|_| "更新代理配置失败：锁被污染".to_string())?;
    guard.mode = normalized_mode.to_string();
    guard.url = proxy_url.trim().to_string();
    guard.client = Some(client);
    Ok(())
}

fn overseas_http_client() -> HttpResult<Client> {
    let guard = overseas_store()
        .read()
        .map_err(|_| "读取海外行情客户端失败".to_string())?;
    if let Some(client) = &guard.client {
        return Ok(client.clone());
    }
    build_overseas_client(&guard.mode, &guard.url)
}

fn request(url: &str, referer: Option<&str>) -> HttpResult<RequestBuilder> {
    let mut request = http_client()?
        .get(url)
        .header(header::USER_AGENT, USER_AGENT)
        .header(header::ACCEPT, "*/*")
        .header(header::ACCEPT_LANGUAGE, "zh-CN,zh;q=0.9,en;q=0.8");
    if let Some(referer) = referer {
        request = request.header(header::REFERER, referer);
    }
    Ok(request)
}

async fn fetch_bytes(url: &str, referer: Option<&str>) -> HttpResult<Vec<u8>> {
    let response = request(url, referer)?
        .send()
        .await
        .map_err(|error| {
            let kind = if error.is_timeout() {
                "超时"
            } else {
                "失败"
            };
            format!("请求{kind} {url}：{error}")
        })?
        .error_for_status()
        .map_err(|error| format!("行情服务返回错误 {url}：{error}"))?;
    response
        .bytes()
        .await
        .map(|bytes| bytes.to_vec())
        .map_err(|error| format!("读取响应失败 {url}：{error}"))
}

pub(crate) async fn fetch_overseas_text(url: &str) -> HttpResult<String> {
    let client = overseas_http_client()?;
    let response = client
        .get(url)
        .header(header::USER_AGENT, USER_AGENT)
        .header(header::ACCEPT, "application/json")
        .send()
        .await
        .map_err(|error| {
            let kind = if error.is_timeout() {
                "超时"
            } else {
                "失败"
            };
            format!("请求海外行情{kind}（可在设置中检查代理）：{error}")
        })?
        .error_for_status()
        .map_err(|error| format!("海外行情服务返回错误 {url}：{error}"))?;
    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("读取海外响应失败 {url}：{error}"))?;
    Ok(decode_utf8_text(&bytes))
}

pub(crate) fn decode_utf8_text(bytes: &[u8]) -> String {
    let (text, _, _) = encoding_rs::UTF_8.decode(bytes);
    text.into_owned()
}

pub(crate) async fn fetch_text(url: &str, referer: Option<&str>) -> HttpResult<String> {
    let bytes = fetch_bytes(url, referer).await?;
    Ok(decode_utf8_text(&bytes))
}

pub(crate) async fn fetch_text_gbk(url: &str, referer: Option<&str>) -> HttpResult<String> {
    let bytes = fetch_bytes(url, referer).await?;
    let (text, _, _) = encoding_rs::GBK.decode(&bytes);
    Ok(text.into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_overseas_proxy_modes() {
        assert!(configure_overseas_proxy("system", "").is_ok());
        assert!(configure_overseas_proxy("direct", "").is_ok());
        assert!(configure_overseas_proxy("custom", "http://127.0.0.1:7890").is_ok());
        assert!(configure_overseas_proxy("custom", "").is_err());
        // 恢复默认
        let _ = configure_overseas_proxy("system", "");
    }
}
