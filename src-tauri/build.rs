fn main() {
  // the app's own command, which, once named here, the page may call only where a capability allows it
  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&["link_media"])))
    .expect("failed to run tauri-build");
}
