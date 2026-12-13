use std::{fs, io::ErrorKind, path::PathBuf};
use tauri::{AppHandle, Manager};

/// Only these files can be read or written from the frontend.
const ALLOWED: [&str; 7] = ["collections", "environments", "history", "settings", "session", "requestenvs", "flows"];

fn file_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    if !ALLOWED.contains(&name) {
        return Err(format!("Unknown data file: {name}"));
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{name}.json")))
}

/// Returns None when the file does not exist yet.
#[tauri::command]
pub fn load_data(app: AppHandle, name: String) -> Result<Option<String>, String> {
    match fs::read_to_string(file_path(&app, &name)?) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Validates JSON, then writes atomically (temp file + rename) so a crash cannot corrupt data.
#[tauri::command]
pub fn save_data(app: AppHandle, name: String, content: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&content).map_err(|e| format!("Invalid JSON: {e}"))?;
    let path = file_path(&app, &name)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}
