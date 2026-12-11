use serde::{Deserialize, Serialize};
use std::{collections::HashMap, sync::Mutex, time::{Duration, Instant}};
use tokio::sync::oneshot;

#[derive(Deserialize)]
pub struct Header {
    key: String,
    value: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Part {
    name: String,
    value: String,
    is_file: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendArgs {
    /// Lets the frontend cancel this request later. One in-flight request per id.
    request_id: String,
    method: String,
    url: String,
    headers: Vec<Header>,
    body: Option<String>,
    /// multipart/form-data rows; takes precedence over `body`.
    multipart: Option<Vec<Part>>,
    timeout_ms: Option<u64>,
    follow_redirects: Option<bool>,
    verify_ssl: Option<bool>,
    proxy: Option<String>,
}

/// Text bodies beyond this are cut for display (the real size is still reported).
const MAX_TEXT: usize = 5 * 1024 * 1024;
/// Binary bodies are only handed to the UI up to this size.
const MAX_BINARY: usize = 20 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponse {
    status: u16,
    status_text: String,
    headers: Vec<(String, String)>,
    body: String,
    is_binary: bool,
    body_base64: Option<String>,
    /// The body was too large to hand over in full.
    truncated: bool,
    time_ms: u64,
    size_bytes: usize,
}

/// Turn a reqwest error into a sentence a person can act on, with the underlying cause appended.
fn describe(e: &reqwest::Error, url: &str) -> String {
    let host = reqwest::Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(str::to_owned))
        .unwrap_or_else(|| url.to_owned());
    let head = if e.is_timeout() {
        "The request timed out.".to_string()
    } else if e.is_connect() {
        format!("Could not connect to {host}. Check the address, your network, and that the server is running.")
    } else if e.is_builder() {
        "The request is invalid.".to_string()
    } else if e.is_redirect() {
        "Too many redirects.".to_string()
    } else if e.is_decode() || e.is_body() {
        "The response could not be read.".to_string()
    } else {
        "The request failed.".to_string()
    };
    let mut causes = Vec::new();
    let mut source = std::error::Error::source(e);
    while let Some(s) = source {
        causes.push(s.to_string());
        source = s.source();
    }
    if causes.is_empty() {
        head
    } else {
        format!("{head} ({})", causes.join(": "))
    }
}

/// Cancel handles for requests that are currently running, by request id.
#[derive(Default)]
pub struct Inflight(Mutex<HashMap<String, oneshot::Sender<()>>>);

/// Sends from the native side, so browser CORS rules do not apply.
#[tauri::command]
pub async fn send_request(state: tauri::State<'_, Inflight>, args: SendArgs) -> Result<HttpResponse, String> {
    let (tx, rx) = oneshot::channel();
    let id = args.request_id.clone();
    state.0.lock().unwrap().insert(id.clone(), tx);
    let result = tokio::select! {
        r = perform(args) => r,
        _ = rx => Err("Request cancelled.".to_string()),
    };
    state.0.lock().unwrap().remove(&id);
    result
}

#[tauri::command]
pub fn cancel_request(state: tauri::State<'_, Inflight>, request_id: String) {
    if let Some(tx) = state.0.lock().unwrap().remove(&request_id) {
        let _ = tx.send(());
    }
}

async fn perform(args: SendArgs) -> Result<HttpResponse, String> {
    let raw_url = args.url.trim().to_string();
    let url = reqwest::Url::parse(&raw_url).map_err(|e| format!("Invalid URL “{raw_url}”: {e}."))?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(format!("Unsupported scheme “{}”. Only http and https are supported.", url.scheme()));
    }

    // timeoutMs: missing means 30 s, 0 means no timeout.
    // Many APIs reject requests that have no User-Agent. A header the user adds replaces this one.
    let mut builder = reqwest::Client::builder().user_agent(concat!("RequestMan/", env!("CARGO_PKG_VERSION")));
    if args.follow_redirects == Some(false) {
        builder = builder.redirect(reqwest::redirect::Policy::none());
    }
    if args.verify_ssl == Some(false) {
        builder = builder.danger_accept_invalid_certs(true);
    }
    if let Some(p) = args.proxy.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
        let proxy = reqwest::Proxy::all(p).map_err(|e| format!("Invalid proxy “{p}”: {e}"))?;
        builder = builder.proxy(proxy);
    }
    match args.timeout_ms.unwrap_or(30_000) {
        0 => {}
        ms => builder = builder.timeout(Duration::from_millis(ms)),
    }
    let client = builder.build().map_err(|e| describe(&e, &raw_url))?;

    let method = reqwest::Method::from_bytes(args.method.trim().to_uppercase().as_bytes())
        .map_err(|_| format!("Invalid HTTP method “{}”.", args.method))?;

    let mut req = client.request(method, url);
    for h in args.headers {
        if !h.key.trim().is_empty() {
            req = req.header(h.key, h.value);
        }
    }
    if let Some(parts) = args.multipart {
        let mut form = reqwest::multipart::Form::new();
        for p in parts {
            if p.is_file {
                let path = std::path::Path::new(&p.value);
                let bytes = std::fs::read(path).map_err(|e| format!("Could not read the file “{}” for field “{}”: {e}", p.value, p.name))?;
                let file_name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "file".into());
                form = form.part(p.name, reqwest::multipart::Part::bytes(bytes).file_name(file_name));
            } else {
                form = form.text(p.name, p.value);
            }
        }
        req = req.multipart(form);
    } else if let Some(body) = args.body {
        req = req.body(body);
    }

    let start = Instant::now();
    let res = req.send().await.map_err(|e| describe(&e, &raw_url))?;
    let status = res.status();
    let headers = res
        .headers()
        .iter()
        .map(|(k, v)| (k.to_string(), String::from_utf8_lossy(v.as_bytes()).into_owned()))
        .collect();
    let bytes = res.bytes().await.map_err(|e| describe(&e, &raw_url))?;

    let size = bytes.len();
    let (body, is_binary, body_base64, truncated) = match std::str::from_utf8(&bytes) {
        Ok(text) if text.len() <= MAX_TEXT => (text.to_string(), false, None, false),
        Ok(text) => {
            let mut end = MAX_TEXT;
            while !text.is_char_boundary(end) {
                end -= 1;
            }
            (text[..end].to_string(), false, None, true)
        }
        Err(_) if size <= MAX_BINARY => {
            use base64::Engine;
            (String::new(), true, Some(base64::engine::general_purpose::STANDARD.encode(&bytes)), false)
        }
        Err(_) => (String::new(), true, None, true),
    };

    Ok(HttpResponse {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("").to_string(),
        headers,
        size_bytes: size,
        body,
        is_binary,
        body_base64,
        truncated,
        time_ms: start.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    fn args(url: &str) -> SendArgs {
        SendArgs {
            request_id: "t".into(),
            method: "GET".into(),
            url: url.into(),
            headers: vec![],
            body: None,
            multipart: None,
            timeout_ms: Some(5_000),
            follow_redirects: None,
            verify_ssl: None,
            proxy: None,
        }
    }

    /// Serve one canned response and hand back the raw request that came in.
    fn serve(response: Vec<u8>) -> (String, std::thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let mut buf = vec![0u8; 8192];
            let n = s.read(&mut buf).unwrap();
            s.write_all(&response).unwrap();
            String::from_utf8_lossy(&buf[..n]).into_owned()
        });
        (url, handle)
    }

    fn http(content_type: &str, body: &[u8]) -> Vec<u8> {
        let mut r = format!("HTTP/1.1 200 OK\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).into_bytes();
        r.extend_from_slice(body);
        r
    }

    #[tokio::test]
    async fn rejects_other_schemes() {
        let e = perform(args("ftp://example.com")).await.err().unwrap();
        assert!(e.contains("Unsupported scheme"), "{e}");
    }

    #[tokio::test]
    async fn rejects_garbage_urls() {
        let e = perform(args("not a url")).await.err().unwrap();
        assert!(e.starts_with("Invalid URL"), "{e}");
    }

    #[tokio::test]
    async fn sends_user_agent_headers_and_body() {
        let (url, req) = serve(http("text/plain", b"hello"));
        let mut a = args(&url);
        a.method = "POST".into();
        a.headers = vec![Header { key: "X-Test".into(), value: "1".into() }];
        a.body = Some("payload".into());
        let res = perform(a).await.unwrap();
        assert_eq!((res.status, res.body.as_str(), res.is_binary), (200, "hello", false));
        let raw = req.join().unwrap().to_lowercase();
        assert!(raw.starts_with("post / http/1.1"), "{raw}");
        assert!(raw.contains("x-test: 1") && raw.contains("user-agent: requestman/") && raw.ends_with("payload"), "{raw}");
    }

    #[tokio::test]
    async fn reports_binary_bodies_as_base64() {
        let (url, _req) = serve(http("image/png", &[0x89, 0x50, 0xff, 0xfe]));
        let res = perform(args(&url)).await.unwrap();
        assert!(res.is_binary && res.body.is_empty() && !res.truncated);
        assert_eq!(res.body_base64.as_deref(), Some("iVD//g=="));
        assert_eq!(res.size_bytes, 4);
    }

    #[tokio::test]
    async fn sends_multipart_text_and_files() {
        let path = std::env::temp_dir().join("requestman-test-upload.txt");
        std::fs::write(&path, "file body").unwrap();
        let (url, req) = serve(http("text/plain", b"ok"));
        let mut a = args(&url);
        a.method = "POST".into();
        a.multipart = Some(vec![
            Part { name: "a".into(), value: "1".into(), is_file: false },
            Part { name: "doc".into(), value: path.to_string_lossy().into_owned(), is_file: true },
        ]);
        perform(a).await.unwrap();
        let raw = req.join().unwrap();
        assert!(raw.to_lowercase().contains("multipart/form-data; boundary="), "{raw}");
        assert!(raw.contains("name=\"a\"") && raw.contains("filename=\"requestman-test-upload.txt\""), "{raw}");
    }

    #[tokio::test]
    async fn names_a_missing_upload_file() {
        let mut a = args("http://127.0.0.1:9/");
        a.multipart = Some(vec![Part { name: "doc".into(), value: "/no/such/file".into(), is_file: true }]);
        let e = perform(a).await.err().unwrap();
        assert!(e.contains("/no/such/file") && e.contains("doc"), "{e}");
    }

    #[tokio::test]
    async fn redirects_can_be_left_alone() {
        let (url, _r) = serve(b"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:9/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec());
        let mut a = args(&url);
        a.follow_redirects = Some(false);
        assert_eq!(perform(a).await.unwrap().status, 302);
    }

    #[tokio::test]
    async fn explains_a_refused_connection() {
        let e = perform(args("http://127.0.0.1:1/")).await.err().unwrap();
        assert!(e.contains("Could not connect to 127.0.0.1"), "{e}");
    }
}
