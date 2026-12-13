use crate::db::{self, Db};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

/// The folder that holds the database (and, from older versions, the JSON files that are moved into it).
pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Returns None when nothing was saved under this name yet. Data from older versions, which kept one JSON
/// file per name, is moved into the database the first time it is asked for.
#[tauri::command]
pub fn load_data(app: AppHandle, db: State<Db>, name: String) -> Result<Option<String>, String> {
    let dir = data_dir(&app)?;
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    db::migrate_legacy(&mut conn, &dir, &name)?;
    db::load(&conn, &name)
}

/// Validates the JSON, then replaces the stored rows for `name` in one transaction, so a crash cannot leave half a save.
#[tauri::command]
pub fn save_data(app: AppHandle, db: State<Db>, name: String, content: String) -> Result<(), String> {
    let dir = data_dir(&app)?;
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    db::migrate_legacy(&mut conn, &dir, &name)?;
    db::save(&mut conn, &name, &content)
}
