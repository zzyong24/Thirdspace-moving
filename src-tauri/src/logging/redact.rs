//! 显式脱敏函数：把明文 secret（API key 等）从任意文本里抹掉。
//! NFR-002/NFR-001 交叉要求：key 只进钥匙串，**永不落日志**。

/// 脱敏占位符。
pub const REDACTED: &str = "[REDACTED]";

/// 将 `secrets` 中每个非空串在 `text` 中的所有出现替换为 [`REDACTED`]。
pub fn redact(text: &str, secrets: &[&str]) -> String {
    let mut out = text.to_string();
    for secret in secrets {
        if !secret.is_empty() {
            out = out.replace(secret, REDACTED);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redact_removes_every_occurrence_of_each_secret() {
        let key = "sk-secret-abc123";
        let text = format!("Incorrect API key: {key}（again: {key}）");
        let out = redact(&text, &[key]);
        assert!(!out.contains(key), "脱敏后不得残留 key：{out}");
        assert!(out.contains(REDACTED));
        // 空 secret 必须被忽略（否则 replace("") 会撑爆输出）
        assert_eq!(redact("plain", &[""]), "plain");
    }
}
