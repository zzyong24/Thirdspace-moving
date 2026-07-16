//! SSE（Server-Sent Events）增量解析器——OpenAI-compatible 流式响应用。
//!
//! 纯状态机：`feed()` 喂入任意切分的字节块，产出完整事件；
//! 事件以空行分隔，`data:` 行取值，`data: [DONE]` 为流结束标记。

/// 单个完整 SSE 事件。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SseEvent {
    /// `data:` 载荷（多行 data 以 `\n` 连接）。
    Data(String),
    /// `data: [DONE]` —— OpenAI 流结束标记。
    Done,
}

/// 增量解析器：内部缓冲跨 chunk 的半个事件。
#[derive(Debug, Default)]
pub struct SseParser {
    buf: String,
}

impl SseParser {
    pub fn new() -> Self {
        Self::default()
    }

    /// 喂入一个 chunk，返回其中完成的事件（可能为空）。
    /// 容忍 `\r\n` 行尾与跨 chunk 切分（包括 `\r\n` 被拦腰切开）。
    pub fn feed(&mut self, chunk: &str) -> Vec<SseEvent> {
        self.buf.push_str(chunk);
        // 行尾归一化（\r\n 可能跨 chunk 切开，故每次对整个缓冲做）
        if self.buf.contains('\r') {
            self.buf = self.buf.replace("\r\n", "\n");
        }
        let mut events = Vec::new();
        while let Some(pos) = self.buf.find("\n\n") {
            let raw_event: String = self.buf.drain(..pos + 2).collect();
            let mut data_lines: Vec<&str> = Vec::new();
            for line in raw_event.lines() {
                if let Some(rest) = line.strip_prefix("data:") {
                    data_lines.push(rest.strip_prefix(' ').unwrap_or(rest));
                }
                // 其余字段（event:/id:/注释行 ":"）对 OpenAI 流无意义，忽略
            }
            if data_lines.is_empty() {
                continue;
            }
            let data = data_lines.join("\n");
            if data.trim() == "[DONE]" {
                events.push(SseEvent::Done);
            } else {
                events.push(SseEvent::Data(data));
            }
        }
        events
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_events_across_chunk_boundaries() {
        let mut p = SseParser::new();
        // 一个事件被拦腰切成三个 chunk
        assert_eq!(p.feed("data: {\"a\""), vec![]);
        assert_eq!(p.feed(":1}"), vec![]);
        assert_eq!(p.feed("\n\ndata: {\"b\":2}\n\n"), vec![
            SseEvent::Data("{\"a\":1}".to_string()),
            SseEvent::Data("{\"b\":2}".to_string()),
        ]);
    }

    #[test]
    fn handles_crlf_done_and_non_data_lines() {
        let mut p = SseParser::new();
        let events = p.feed(": keep-alive\r\n\r\ndata: {\"x\":1}\r\n\r\ndata: [DONE]\r\n\r\n");
        assert_eq!(events, vec![SseEvent::Data("{\"x\":1}".to_string()), SseEvent::Done]);
    }
}
