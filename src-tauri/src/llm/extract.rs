//! 结构化输出降级路径的「输出抽取」（SERVICE_CONTRACT §3）：
//! 剥 markdown 代码栅栏 → 找首个平衡 JSON 片段。纯函数，便于单测。

/// 若文本含 markdown 代码栅栏（```json ... ``` 或 ``` ... ```），
/// 返回首个栅栏内部内容；否则原样返回。
pub fn strip_code_fences(text: &str) -> &str {
    let Some(open) = text.find("```") else {
        return text;
    };
    let after_open = &text[open + 3..];
    // 跳过语言标签行（``` 或 ```json 之后到行尾）
    let body_start = match after_open.find('\n') {
        Some(i) => i + 1,
        None => return text, // 开栅栏后没有换行，不视为有效栅栏
    };
    let body = &after_open[body_start..];
    match body.find("```") {
        Some(close) => body[..close].trim(),
        None => text, // 无闭合栅栏，原样返回
    }
}

/// 找到首个平衡的 JSON 对象/数组片段（`{...}` 或 `[...]`），
/// 正确处理字符串字面量内的括号与转义。找不到返回 None。
pub fn find_first_balanced_json(text: &str) -> Option<&str> {
    let start = text.find(['{', '['])?;
    let bytes = text.as_bytes();
    let mut depth: u32 = 0;
    let mut in_string = false;
    let mut escaped = false;
    for (i, &b) in bytes.iter().enumerate().skip(start) {
        if in_string {
            if escaped {
                escaped = false;
            } else if b == b'\\' {
                escaped = true;
            } else if b == b'"' {
                in_string = false;
            }
            continue;
        }
        match b {
            b'"' => in_string = true,
            b'{' | b'[' => depth += 1,
            b'}' | b']' => {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    return Some(&text[start..=i]);
                }
            }
            _ => {}
        }
    }
    None // 未闭合
}

/// 组合抽取：剥栅栏 → 找首个平衡 JSON。
pub fn extract_json(text: &str) -> Option<String> {
    find_first_balanced_json(strip_code_fences(text)).map(|s| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_markdown_fence_with_language_tag() {
        let text = "好的，结果如下：\n```json\n{\"title\":\"开场\"}\n```\n请查收。";
        assert_eq!(extract_json(text).as_deref(), Some("{\"title\":\"开场\"}"));
        // 无语言标签的栅栏
        let text2 = "```\n[1,2,3]\n```";
        assert_eq!(extract_json(text2).as_deref(), Some("[1,2,3]"));
    }

    #[test]
    fn finds_balanced_json_in_prose_with_braces_in_strings() {
        // 字符串字面量里的 } 与转义引号不得截断平衡扫描
        let text = r#"说明文字 {"a":"含}括号\"引号","b":{"c":1}} 尾巴 {"d":2}"#;
        assert_eq!(
            extract_json(text).as_deref(),
            Some(r#"{"a":"含}括号\"引号","b":{"c":1}}"#)
        );
    }

    #[test]
    fn returns_none_when_no_json_present() {
        assert_eq!(extract_json("抱歉，我做不到。"), None);
        assert_eq!(extract_json("未闭合 {\"a\":1"), None);
    }
}
