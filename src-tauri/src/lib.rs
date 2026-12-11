mod http;
mod store;

pub fn run() {
    tauri::Builder::default()
        .manage(http::Inflight::default())
        .invoke_handler(tauri::generate_handler![
            http::send_request,
            http::cancel_request,
            store::load_data,
            store::save_data
        ])
        .run(tauri::generate_context!())
        .expect("error while running RequestMan");
}
