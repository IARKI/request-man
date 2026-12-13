mod db;
mod http;
mod store;

use std::sync::Mutex;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .manage(http::Inflight::default())
        .setup(|app| {
            let dir = store::data_dir(app.handle())?;
            let conn = db::open(&dir.join("requestman.db"))?;
            app.manage(db::Db(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            http::send_request,
            http::cancel_request,
            store::load_data,
            store::save_data
        ])
        .run(tauri::generate_context!())
        .expect("error while running RequestMan");
}
