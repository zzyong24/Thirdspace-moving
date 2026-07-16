mod error;
pub mod llm;
pub mod logging;
mod schema;

pub use error::AppError;

/// 最小链路验证 command：前端 typed adapter（src/api/index.ts）的 `ping()` 对应端。
#[tauri::command]
fn ping() -> String {
    "pong".to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![ping])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
