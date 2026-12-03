use tauri::{DragDropEvent, WindowEvent};
use tauri_plugin_fs::FsExt;

// The desktop app: the web interface in a window, with the system's file dialogs and access to the files picked in
// them or dropped on the window (and to nothing else; see capabilities/default.json).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    // after fs, whose scope it keeps: a file picked or dropped stays readable in later launches
    .plugin(tauri_plugin_persisted_scope::init())
    // A file dropped on the window becomes readable and writable, as one picked in a dialog does; a dropped folder
    // grants nothing. (The fs plugin's own grant, which would take a folder and all under it, is off in
    // tauri.conf.json.) This runs as the drop is sent to the page, before the page can ask to read anything.
    .on_window_event(|window, event| {
      if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
        let scope = window.fs_scope();
        for path in paths.iter().filter(|p| p.is_file()) {
          let _ = scope.allow_file(path);
        }
      }
    })
    .run(tauri::generate_context!())
    .expect("error while running desin");
}
