// The project-folder flow as the page drives it, through Tauri's own IPC: the app built as run() builds it (its plugins,
// link_media, its capabilities from capabilities/default.json, the fs scope), on Tauri's mock runtime, as no window can
// be opened here. Each call is the one the page's fs plugin or link_media sends (command, arguments, headers), from the
// window "main" at the app's own origin; what reaches disk is checked on disk.
use serde_json::{Value, json};
use std::{fs, path::Path, path::PathBuf};
use tauri::{
  Manager, WebviewWindow, WebviewWindowBuilder,
  http::HeaderMap,
  ipc::{CallbackFn, InvokeBody},
  test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
  utils::config::AppDirectoriesOverride,
  webview::InvokeRequest,
};
use tauri_plugin_fs::FsExt;

// the test's own folder under the system's temporary folder, removed when the test ends, a failure included
struct Temp(PathBuf);
impl Drop for Temp {
  fn drop(&mut self) {
    let _ = fs::remove_dir_all(&self.0);
  }
}

// cmd with body and headers, sent from the window's page as the page's invoke sends it: what it answers, or why not
fn send(w: &WebviewWindow<MockRuntime>, cmd: &str, body: InvokeBody, headers: HeaderMap) -> Result<Value, Value> {
  get_ipc_response(
    w,
    InvokeRequest {
      cmd: cmd.into(),
      callback: CallbackFn(0),
      error: CallbackFn(1),
      // where the built app serves its page from
      url: if cfg!(windows) { "http://tauri.localhost" } else { "tauri://localhost" }.parse().unwrap(),
      body,
      headers,
      invoke_key: INVOKE_KEY.into(),
    },
  )
  .map(|b| b.deserialize().unwrap())
}
// a command whose arguments are JSON (all but write_file)
fn invoke(w: &WebviewWindow<MockRuntime>, cmd: &str, args: Value) -> Result<Value, Value> {
  send(w, cmd, InvokeBody::Json(args), HeaderMap::new())
}
// the fs plugin's writeFile(path, bytes): the bytes as the body, the path encodeURIComponent'd in a header, and
// options JSON.stringify(undefined), which fetch sends as "undefined"
fn write_file(w: &WebviewWindow<MockRuntime>, path: &Path, bytes: &[u8]) -> Result<Value, Value> {
  let encoded: String = path.to_str().unwrap().bytes()
    .map(|b| if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
    .collect();
  let mut headers = HeaderMap::new();
  headers.insert("content-type", "application/octet-stream".parse().unwrap());
  headers.insert("path", encoded.parse().unwrap());
  headers.insert("options", "undefined".parse().unwrap());
  send(w, "plugin:fs|write_file", InvokeBody::Raw(bytes.to_vec()), headers)
}

#[test]
fn a_project_folder_through_the_apps_ipc() {
  let tmp = std::env::temp_dir().join(format!("desin-ipc-{}", std::process::id()));
  let _ = fs::remove_dir_all(&tmp);
  let _removed = Temp(tmp.clone());
  let (projects, picked, outside) = (tmp.join("projects"), tmp.join("picked"), tmp.join("outside"));
  for dir in [&projects, &picked, &outside] {
    fs::create_dir_all(dir).unwrap();
  }
  let (clip, never) = (picked.join("clip.mp4"), picked.join("never.mp4"));
  fs::write(&clip, b"a video").unwrap();
  fs::write(&never, b"another").unwrap();

  // the app as run() builds it, its config and capabilities included; its data folder (where persisted-scope keeps
  // the grants) in the test's folder, not the person's
  let mut context = tauri::generate_context!(test = true);
  context.config_mut().app.app_directories_override = Some(AppDirectoriesOverride::Root(tmp.join("app-data")));
  let app = desin_lib::app(mock_builder()).build(context).unwrap();
  let main = WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0]).unwrap().build().unwrap();
  assert_eq!(main.label(), "main");

  // 1. the folder dialog's grant, open({ directory: true, recursive: true }) (tauri-plugin-dialog's open command)
  main.try_fs_scope().unwrap().allow_directory(&projects, true).unwrap();
  main.state::<tauri::scope::Scopes>().allow_directory(&projects, true).unwrap();
  // 2. a file dialog's grant (a drop grants the same, allow_file): one file, outside the projects folder
  main.try_fs_scope().unwrap().allow_file(&clip).unwrap();
  main.state::<tauri::scope::Scopes>().allow_file(&clip).unwrap();
  // persisted-scope ran on the mock runtime, and kept the grants
  assert!(tmp.join("app-data/.persisted-scope").is_file());

  // 3. makeProject: the names there, then the project's folders
  let p = projects.join("p");
  assert_eq!(invoke(&main, "plugin:fs|read_dir", json!({ "path": projects })), Ok(json!([])));
  for dir in [&p, &p.join("media"), &p.join("exports")] {
    assert_eq!(invoke(&main, "plugin:fs|mkdir", json!({ "path": dir })), Ok(Value::Null));
    assert!(dir.is_dir());
  }
  // the project saved
  let file = p.join("p.desin");
  assert_eq!(write_file(&main, &file, b"{\"v\":1}"), Ok(Value::Null));
  assert_eq!(fs::read(&file).unwrap(), b"{\"v\":1}");
  // listProjects: the folder's folders, then each one's project file and media folder
  let listed = invoke(&main, "plugin:fs|read_dir", json!({ "path": projects })).unwrap();
  assert!(listed.as_array().unwrap().iter().any(|e| e["name"] == "p" && e["isDirectory"] == true), "{listed}");
  let stat = invoke(&main, "plugin:fs|stat", json!({ "path": file })).unwrap();
  assert!(stat["isFile"] == true && stat["mtime"].is_number(), "{stat}");
  assert_eq!(invoke(&main, "plugin:fs|stat", json!({ "path": p.join("media") })).unwrap()["isDirectory"], true);
  // linkMedia: the media folder's names, the picked file's stat, the link, then the file read from the link
  assert_eq!(invoke(&main, "plugin:fs|read_dir", json!({ "path": p.join("media") })), Ok(json!([])));
  assert_eq!(invoke(&main, "plugin:fs|stat", json!({ "path": clip })).unwrap()["isFile"], true);
  let linked = p.join("media/clip.mp4");
  let how = invoke(&main, "link_media", json!({ "src": clip, "dst": linked })).unwrap();
  assert!(["symlink", "hardlink", "copy"].contains(&how.as_str().unwrap()), "{how}");
  assert_eq!(invoke(&main, "plugin:fs|read_file", json!({ "path": linked })), Ok(json!(b"a video")));
  assert_eq!(invoke(&main, "plugin:fs|exists", json!({ "path": linked })), Ok(json!(true)));

  // 4. refused, and nothing made: a file never granted (beside the one that was)
  let gone = p.join("media/never.mp4");
  assert_eq!(invoke(&main, "link_media", json!({ "src": never, "dst": gone })), Err(json!("not allowed")));
  assert!(gone.symlink_metadata().is_err());
  // a link outside the projects folder
  let out = outside.join("clip.mp4");
  assert_eq!(invoke(&main, "link_media", json!({ "src": clip, "dst": out })), Err(json!("not allowed")));
  assert!(out.symlink_metadata().is_err());
  // a folder outside it
  let made = outside.join("q");
  let why = invoke(&main, "plugin:fs|mkdir", json!({ "path": made })).unwrap_err();
  assert!(why.as_str().unwrap().contains("forbidden path"), "{why}");
  assert!(made.symlink_metadata().is_err());
  // a link over what is there (the project file), which stays as it was
  let why = invoke(&main, "link_media", json!({ "src": clip, "dst": file })).unwrap_err();
  assert!(why.as_str().unwrap().starts_with("already there"), "{why}");
  assert_eq!(fs::read(&file).unwrap(), b"{\"v\":1}");

  // 5. the capability is what allows: the same link_media as above from a window it does not name is refused by the
  // ACL, as is an fs command it does not list from "main" (inside the projects folder), and nothing changes
  let other = WebviewWindowBuilder::new(&app, "other", Default::default()).build().unwrap();
  let again = p.join("media/clip-2.mp4");
  let why = invoke(&other, "link_media", json!({ "src": clip, "dst": again })).unwrap_err();
  assert!(why.as_str().unwrap().contains("link_media not allowed"), "{why}");
  assert!(again.symlink_metadata().is_err());
  let why = invoke(&main, "plugin:fs|remove", json!({ "path": file })).unwrap_err();
  assert!(why.as_str().unwrap().contains("remove not allowed"), "{why}");
  assert!(file.is_file());
}
