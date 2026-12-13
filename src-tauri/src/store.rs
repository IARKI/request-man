use crate::db::{self, Db};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

/// The folder that holds the database.
pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Returns None when nothing was saved under this name yet.
#[tauri::command]
pub fn load_data(db: State<Db>, name: String) -> Result<Option<String>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    db::load(&conn, &name)
}

/// Validates the JSON, then replaces the stored rows for `name` in one transaction, so a crash cannot leave half a save.
#[tauri::command]
pub fn save_data(db: State<Db>, name: String, content: String) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    db::save(&mut conn, &name, &content)
}
