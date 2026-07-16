//! OpenAI-compatible Chat Completions 客户端（SERVICE_CONTRACT §3）。
//!
//! - 非流式 [`LlmClient::chat`] / 流式 [`LlmClient::chat_stream`]（SSE，供 T-015）。
//! - HTTP 单次超时 30s（契约 §4.2）；TRANSIENT/RATE 自动退避重试（[`RetryPolicy`]）。
//! - 每次调用（含失败）落 AI 调用日志（NFR-001）；供应商响应原文一律先过脱敏，
//!   **key 永不入日志、永不入 AppError**。

use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde_json::{json, Value};

use crate::error::AppError;
use crate::logging::{prompt_hash, redact, AiCallLogger, AiCallRecord};

use super::error_map::map_provider_error;
use super::retry::{tokio_sleep, RetryPolicy, SleepFn};
use super::sse::{SseEvent, SseParser};
use super::types::{ChatMessage, LlmProfile, Purpose};

/// 一次 chat 调用的输入。
#[derive(Debug, Clone)]
pub struct ChatRequest {
    pub purpose: Purpose,
    pub messages: Vec<ChatMessage>,
    /// OpenAI `response_format` 原样透传（结构化输出封装用）。
    pub response_format: Option<Value>,
    pub temperature: Option<f64>,
    pub max_tokens: Option<u32>,
    /// 调用方预估花费（进 NFR-001 日志的 `cost_est` 字段）。
    pub cost_est: Option<f64>,
}

impl ChatRequest {
    pub fn new(purpose: Purpose, messages: Vec<ChatMessage>) -> Self {
        Self {
            purpose,
            messages,
            response_format: None,
            temperature: None,
            max_tokens: None,
            cost_est: None,
        }
    }
}

/// 一次 chat 调用的结果。
#[derive(Debug, Clone, PartialEq)]
pub struct ChatOutcome {
    pub content: String,
    pub tokens_in: Option<u64>,
    pub tokens_out: Option<u64>,
    pub duration_ms: u64,
}

/// OpenAI-compatible 客户端。key 明文只驻留内存，不序列化、不入日志。
pub struct LlmClient {
    profile: LlmProfile,
    api_key: String,
    http: reqwest::Client,
    sleep: SleepFn,
    retry: RetryPolicy,
    logger: Option<AiCallLogger>,
}

impl LlmClient {
    /// 契约 §4.2：提交/查询单次超时 30s。
    pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(30);

    /// `api_key` 为按 `profile.api_key_ref` 从钥匙串解析出的明文 key（调用方负责解析）。
    pub fn new(profile: LlmProfile, api_key: impl Into<String>) -> Result<Self, AppError> {
        Self::with_timeout(profile, api_key, Self::DEFAULT_TIMEOUT)
    }

    pub fn with_timeout(
        profile: LlmProfile,
        api_key: impl Into<String>,
        timeout: Duration,
    ) -> Result<Self, AppError> {
        let http = reqwest::Client::builder()
            .timeout(timeout)
            .build()
            .map_err(|e| AppError::new("E_PROVIDER_PARAM", format!("HTTP 客户端构建失败：{e}"), false))?;
        Ok(Self {
            profile,
            api_key: api_key.into(),
            http,
            sleep: tokio_sleep(),
            retry: RetryPolicy::default(),
            logger: None,
        })
    }

    /// 注入 sleep（测试用记录器，不真睡）。
    pub fn with_sleep_fn(mut self, sleep: SleepFn) -> Self {
        self.sleep = sleep;
        self
    }

    pub fn with_retry_policy(mut self, retry: RetryPolicy) -> Self {
        self.retry = retry;
        self
    }

    /// 挂接 AI 调用日志（NFR-001）。不挂则不落盘（测试/工具场景）。
    pub fn with_logger(mut self, logger: AiCallLogger) -> Self {
        self.logger = Some(logger);
        self
    }

    pub fn profile(&self) -> &LlmProfile {
        &self.profile
    }

    /// 非流式调用。自动重试 RATE/TRANSIENT（退避见 [`RetryPolicy`]），落日志。
    pub async fn chat(&self, req: &ChatRequest) -> Result<ChatOutcome, AppError> {
        let started = Instant::now();
        let body = self.build_body(req, false);
        let result = async {
            let resp = self.send_with_retry(&body).await?;
            let value: Value = resp
                .json()
                .await
                .map_err(|e| self.transient(format!("读取供应商响应失败：{e}")))?;
            let content = value["choices"][0]["message"]["content"]
                .as_str()
                .ok_or_else(|| {
                    AppError::new(
                        "E_VALIDATION",
                        "供应商响应缺少 choices[0].message.content",
                        false,
                    )
                })?
                .to_string();
            let tokens_in = value["usage"]["prompt_tokens"].as_u64();
            let tokens_out = value["usage"]["completion_tokens"].as_u64();
            Ok::<_, AppError>((content, tokens_in, tokens_out))
        }
        .await;
        self.finish(req, started, result)
    }

    /// 流式调用（SSE）。每个增量 delta 回调 `on_delta`，返回聚合结果。
    /// 建连前的状态错误参与重试；流已开始后出错不重试（直接 TRANSIENT）。
    pub async fn chat_stream(
        &self,
        req: &ChatRequest,
        on_delta: &mut dyn FnMut(&str),
    ) -> Result<ChatOutcome, AppError> {
        let started = Instant::now();
        let body = self.build_body(req, true);
        let result = async {
            let resp = self.send_with_retry(&body).await?;
            let mut parser = SseParser::new();
            let mut content = String::new();
            let mut tokens_in = None;
            let mut tokens_out = None;
            let mut stream = resp.bytes_stream();
            'outer: while let Some(chunk) = stream.next().await {
                let chunk =
                    chunk.map_err(|e| self.transient(format!("读取流式响应失败：{e}")))?;
                for event in parser.feed(&String::from_utf8_lossy(&chunk)) {
                    match event {
                        SseEvent::Done => break 'outer,
                        SseEvent::Data(data) => {
                            // 单条坏 JSON 事件跳过，不中断整个流
                            let Ok(value) = serde_json::from_str::<Value>(&data) else {
                                continue;
                            };
                            if let Some(delta) = value["choices"][0]["delta"]["content"].as_str()
                            {
                                if !delta.is_empty() {
                                    content.push_str(delta);
                                    on_delta(delta);
                                }
                            }
                            // usage 通常出现在最后一个事件（stream_options.include_usage）
                            if let Some(u) = value.get("usage").filter(|u| !u.is_null()) {
                                tokens_in = u["prompt_tokens"].as_u64().or(tokens_in);
                                tokens_out = u["completion_tokens"].as_u64().or(tokens_out);
                            }
                        }
                    }
                }
            }
            Ok::<_, AppError>((content, tokens_in, tokens_out))
        }
        .await;
        self.finish(req, started, result)
    }

    // ---------- 内部 ----------

    fn endpoint(&self) -> String {
        format!(
            "{}/chat/completions",
            self.profile.base_url.trim_end_matches('/')
        )
    }

    fn build_body(&self, req: &ChatRequest, stream: bool) -> Value {
        let mut body = json!({
            "model": self.profile.model,
            "messages": req.messages,
        });
        if let Some(t) = req.temperature {
            body["temperature"] = json!(t);
        }
        if let Some(m) = req.max_tokens {
            body["max_tokens"] = json!(m);
        }
        if let Some(rf) = &req.response_format {
            body["response_format"] = rf.clone();
        }
        if stream {
            body["stream"] = json!(true);
            body["stream_options"] = json!({ "include_usage": true });
        }
        body
    }

    /// 供应商响应原文可能回显 key（如 401 body），一律先脱敏（key 永不入日志/错误）。
    fn redact_text(&self, text: &str) -> String {
        redact(text, &[self.api_key.as_str()])
    }

    fn transient(&self, message: String) -> AppError {
        AppError::new("E_PROVIDER_TRANSIENT", self.redact_text(&message), true)
    }

    async fn send_once(&self, body: &Value) -> Result<reqwest::Response, AppError> {
        self.http
            .post(self.endpoint())
            .bearer_auth(&self.api_key)
            .json(body)
            .send()
            .await
            .map_err(|e| self.transient(format!("请求供应商失败：{e}")))
    }

    /// 契约 §4.2：RATE/TRANSIENT（retriable）退避重试 ≤ max_retries 次。
    async fn send_with_retry(&self, body: &Value) -> Result<reqwest::Response, AppError> {
        let mut attempt: u32 = 0;
        loop {
            let err = match self.send_once(body).await {
                Ok(resp) if resp.status().is_success() => return Ok(resp),
                Ok(resp) => self.error_from_response(resp).await,
                Err(err) => err,
            };
            if err.retriable && attempt < self.retry.max_retries {
                (self.sleep)(self.retry.delay(attempt)).await;
                attempt += 1;
                continue;
            }
            return Err(err);
        }
    }

    async fn error_from_response(&self, resp: reqwest::Response) -> AppError {
        let status = resp.status().as_u16();
        let body_text = resp.text().await.unwrap_or_default();
        let parsed: Option<Value> = serde_json::from_str(&body_text).ok();
        let error_type = parsed
            .as_ref()
            .and_then(|v| v["error"]["type"].as_str())
            .map(str::to_string);
        let provider_msg = parsed
            .as_ref()
            .and_then(|v| v["error"]["message"].as_str())
            .map(str::to_string)
            .unwrap_or_else(|| body_text.chars().take(200).collect());
        let (code, retriable) = map_provider_error(status, error_type.as_deref());
        AppError::new(
            code,
            self.redact_text(&format!("供应商返回 HTTP {status}：{provider_msg}")),
            retriable,
        )
        .with_detail(json!({ "status": status, "provider_error_type": error_type }))
    }

    /// 统一收尾：算耗时、落 NFR-001 日志（失败调用也落），再返回。
    fn finish(
        &self,
        req: &ChatRequest,
        started: Instant,
        result: Result<(String, Option<u64>, Option<u64>), AppError>,
    ) -> Result<ChatOutcome, AppError> {
        let duration_ms = started.elapsed().as_millis() as u64;
        match result {
            Ok((content, tokens_in, tokens_out)) => {
                let outcome = ChatOutcome { content, tokens_in, tokens_out, duration_ms };
                self.log_call(req, duration_ms, Some(&outcome), None);
                Ok(outcome)
            }
            Err(err) => {
                self.log_call(req, duration_ms, None, Some(&err));
                Err(err)
            }
        }
    }

    fn log_call(
        &self,
        req: &ChatRequest,
        duration_ms: u64,
        outcome: Option<&ChatOutcome>,
        err: Option<&AppError>,
    ) {
        let Some(logger) = &self.logger else { return };
        let prompt_concat = req
            .messages
            .iter()
            .map(|m| format!("{}:{}", m.role, m.content))
            .collect::<Vec<_>>()
            .join("\n");
        let record = AiCallRecord {
            ts: chrono::Utc::now().to_rfc3339(),
            purpose: req.purpose.as_str().to_string(),
            model: self.profile.model.clone(),
            prompt_hash: prompt_hash(&prompt_concat),
            tokens_in: outcome.and_then(|o| o.tokens_in),
            tokens_out: outcome.and_then(|o| o.tokens_out),
            cost_est: req.cost_est,
            duration_ms,
            ok: err.is_none(),
            error_code: err.map(|e| e.code.clone()),
        };
        // 日志写失败不阻塞主流程（尽力而为；错误静默是刻意的）
        let _ = logger.append(&record);
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use httpmock::prelude::*;
    use serde_json::json;

    use super::*;

    fn recording_sleep() -> (SleepFn, Arc<Mutex<Vec<Duration>>>) {
        let rec: Arc<Mutex<Vec<Duration>>> = Arc::new(Mutex::new(Vec::new()));
        let r = rec.clone();
        let f: SleepFn = Arc::new(move |d| {
            r.lock().unwrap().push(d);
            Box::pin(async {})
        });
        (f, rec)
    }

    fn test_client(server: &MockServer, api_key: &str) -> LlmClient {
        let profile = LlmProfile {
            base_url: server.base_url(),
            api_key_ref: "keyring://test".into(),
            model: "test-model".into(),
        };
        LlmClient::new(profile, api_key).unwrap()
    }

    #[tokio::test]
    async fn chat_success_returns_content_and_usage() {
        let server = MockServer::start_async().await;
        let mock = server
            .mock_async(|when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .header("authorization", "Bearer test-key")
                    .body_contains("test-model");
                then.status(200).json_body(json!({
                    "choices": [{"message": {"role": "assistant", "content": "你好"}}],
                    "usage": {"prompt_tokens": 12, "completion_tokens": 3}
                }));
            })
            .await;

        let client = test_client(&server, "test-key");
        let req = ChatRequest::new(Purpose::Assistant, vec![ChatMessage::user("hi")]);
        let outcome = client.chat(&req).await.unwrap();

        assert_eq!(outcome.content, "你好");
        assert_eq!(outcome.tokens_in, Some(12));
        assert_eq!(outcome.tokens_out, Some(3));
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn chat_401_maps_to_auth_and_key_never_leaks_to_log_or_error() {
        let key = "sk-secret-abc123";
        let server = MockServer::start_async().await;
        server
            .mock_async(move |when, then| {
                when.method(POST).path("/chat/completions");
                then.status(401).json_body(json!({
                    "error": {
                        "message": format!("Incorrect API key provided: {key}"),
                        "type": "invalid_request_error",
                        "code": "invalid_api_key"
                    }
                }));
            })
            .await;

        let logs_dir = tempfile::tempdir().unwrap();
        let client =
            test_client(&server, key).with_logger(AiCallLogger::new(logs_dir.path()));
        let req = ChatRequest::new(Purpose::Polish, vec![ChatMessage::user("润色这段")]);
        let err = client.chat(&req).await.unwrap_err();

        // 401 → E_PROVIDER_AUTH，不可重试
        assert_eq!(err.code, "E_PROVIDER_AUTH");
        assert!(!err.retriable);
        // key 不得进 AppError（message + detail 全文）
        let err_text = serde_json::to_string(&err).unwrap();
        assert!(!err_text.contains(key), "AppError 泄漏了 key：{err_text}");

        // 失败调用也必须落日志，且日志全文不含 key
        let mut log_files: Vec<_> = std::fs::read_dir(logs_dir.path())
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| {
                p.file_name()
                    .unwrap()
                    .to_string_lossy()
                    .starts_with("ai_calls-")
            })
            .collect();
        assert_eq!(log_files.len(), 1, "应有且仅有一个当日日志文件");
        let content = std::fs::read_to_string(log_files.pop().unwrap()).unwrap();
        assert!(!content.contains(key), "日志泄漏了 key：{content}");
        let rec: AiCallRecord = serde_json::from_str(content.lines().next().unwrap()).unwrap();
        assert!(!rec.ok);
        assert_eq!(rec.error_code.as_deref(), Some("E_PROVIDER_AUTH"));
        assert_eq!(rec.purpose, "polish");
        assert_eq!(rec.model, "test-model");
        assert_eq!(rec.prompt_hash.len(), 16);
    }

    #[tokio::test]
    async fn chat_429_retries_with_contract_backoff_then_errors() {
        let server = MockServer::start_async().await;
        let mock = server
            .mock_async(|when, then| {
                when.method(POST).path("/chat/completions");
                then.status(429).json_body(json!({
                    "error": {"message": "Rate limit reached", "type": "rate_limit_exceeded"}
                }));
            })
            .await;

        let (sleep, delays) = recording_sleep();
        let client = test_client(&server, "test-key").with_sleep_fn(sleep);
        let req = ChatRequest::new(Purpose::Storyboard, vec![ChatMessage::user("拆分镜")]);
        let err = client.chat(&req).await.unwrap_err();

        assert_eq!(err.code, "E_PROVIDER_RATE");
        assert!(err.retriable);
        // 首次 + 3 次重试 = 4 次请求（契约 §4.2 ≤3 次）
        assert_eq!(mock.hits_async().await, 4);
        // 退避 2s × 2^attempt
        assert_eq!(
            *delays.lock().unwrap(),
            vec![
                Duration::from_secs(2),
                Duration::from_secs(4),
                Duration::from_secs(8)
            ]
        );
    }

    #[tokio::test]
    async fn chat_timeout_maps_to_transient() {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.method(POST).path("/chat/completions");
                then.status(200)
                    .delay(Duration::from_millis(800))
                    .json_body(json!({"choices": [{"message": {"content": "迟到"}}]}));
            })
            .await;

        let profile = LlmProfile {
            base_url: server.base_url(),
            api_key_ref: "keyring://test".into(),
            model: "test-model".into(),
        };
        let (sleep, _) = recording_sleep();
        let client = LlmClient::with_timeout(profile, "test-key", Duration::from_millis(100))
            .unwrap()
            .with_retry_policy(RetryPolicy {
                max_retries: 0,
                ..RetryPolicy::default()
            })
            .with_sleep_fn(sleep);
        let req = ChatRequest::new(Purpose::Review, vec![ChatMessage::user("审一下")]);
        let err = client.chat(&req).await.unwrap_err();

        assert_eq!(err.code, "E_PROVIDER_TRANSIENT");
        assert!(err.retriable);
    }

    #[tokio::test]
    async fn chat_stream_parses_sse_deltas_and_usage() {
        let server = MockServer::start_async().await;
        let sse_body = concat!(
            "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\n\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"好\"}}]}\n\n",
            "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":5,\"completion_tokens\":2}}\n\n",
            "data: [DONE]\n\n"
        );
        let mock = server
            .mock_async(move |when, then| {
                when.method(POST)
                    .path("/chat/completions")
                    .body_contains("\"stream\":true");
                then.status(200)
                    .header("content-type", "text/event-stream")
                    .body(sse_body);
            })
            .await;

        let client = test_client(&server, "test-key");
        let req = ChatRequest::new(Purpose::Assistant, vec![ChatMessage::user("hi")]);
        let mut deltas: Vec<String> = Vec::new();
        let outcome = client
            .chat_stream(&req, &mut |d| deltas.push(d.to_string()))
            .await
            .unwrap();

        assert_eq!(deltas, vec!["你".to_string(), "好".to_string()]);
        assert_eq!(outcome.content, "你好");
        assert_eq!(outcome.tokens_in, Some(5));
        assert_eq!(outcome.tokens_out, Some(2));
        mock.assert_async().await;
    }
}
