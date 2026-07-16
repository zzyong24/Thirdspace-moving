//! 文件系统写入 util —— 原子替换（SERVICE_CONTRACT §1 兼容规则 / §2 写审计契约）。
//!
//! 所有写 `ai-context/` 与项目 json 的路径必须走 `atomic_write`：
//! 临时文件 + rename，禁止部分写。本 util 为跨切片复用件（后续剧本/资产/
//! 提示词等域的写路径一律 import 这里，不得各写一套）。

use std::io::Write;
use std::path::Path;

use crate::error::AppError;

/// io 错误 → AppError 统一映射（契约 §5 `E_FS_*` 命名空间）。
pub fn map_io_error(e: &std::io::Error, path: &Path) -> AppError {
    let code = if e.kind() == std::io::ErrorKind::PermissionDenied {
        "E_FS_DENIED"
    } else {
        "E_FS_IO"
    };
    AppError::new(
        code,
        format!("文件操作失败：{}（{}）", path.display(), e),
        false,
    )
}

/// 原子替换写入：先写同目录临时文件，再 rename 到目标路径。
///
/// rename 在同一文件系统内是原子的，读方要么看到旧内容要么看到新内容，
/// 永远不会读到半个文件（契约 §1：写入方须整文件原子替换）。
pub fn atomic_write(path: &Path, contents: &[u8]) -> Result<(), AppError> {
    let dir = path
        .parent()
        .ok_or_else(|| AppError::new("E_FS_IO", format!("无父目录：{}", path.display()), false))?;
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");
    // 临时文件放同目录，保证 rename 不跨文件系统
    let tmp_path = dir.join(format!(".{}.tmp.{}", file_name, std::process::id()));

    let mut tmp = std::fs::File::create(&tmp_path).map_err(|e| map_io_error(&e, &tmp_path))?;
    tmp.write_all(contents)
        .and_then(|_| tmp.sync_all())
        .map_err(|e| {
            let _ = std::fs::remove_file(&tmp_path);
            map_io_error(&e, &tmp_path)
        })?;
    drop(tmp);

    std::fs::rename(&tmp_path, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp_path);
        map_io_error(&e, path)
    })
}

/// 原子写入 JSON（pretty 格式，便于 git diff 与外部 agent 阅读 —— FR-012）。
pub fn atomic_write_json<T: serde::Serialize>(path: &Path, value: &T) -> Result<(), AppError> {
    let text = serde_json::to_string_pretty(value).map_err(|e| {
        AppError::new("E_VALIDATION", format!("JSON 序列化失败：{e}"), false)
    })?;
    atomic_write(path, text.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_write_replaces_content_and_leaves_no_temp_files() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("data.json");

        atomic_write(&target, b"old").unwrap();
        atomic_write(&target, b"new").unwrap();

        assert_eq!(std::fs::read_to_string(&target).unwrap(), "new");
        // 目录里除目标文件外不得残留临时文件
        let names: Vec<String> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, vec!["data.json".to_string()]);
    }
}
