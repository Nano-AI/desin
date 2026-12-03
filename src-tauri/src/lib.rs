// The desktop app: the web interface in a window, with the system's file dialogs and access to the files picked in
// them or dropped on the window (and to nothing else; see capabilities/default.json).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    // after fs, whose scope it keeps: a file picked or dropped stays readable in later launches
    .plugin(tauri_plugin_persisted_scope::init())
    .run(tauri::generate_context!())
    .expect("error while running desin");
}
