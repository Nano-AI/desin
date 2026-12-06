use std::path::{Path, PathBuf};
use tauri::{DragDropEvent, Runtime, WindowEvent};
use tauri_plugin_fs::FsExt;

// one way to put a file at a new path, and its name
type Step = (&'static str, fn(&Path, &Path) -> std::io::Result<()>);
#[cfg(unix)]
fn symlink(src: &Path, dst: &Path) -> std::io::Result<()> {
  std::os::unix::fs::symlink(src, dst)
}
// fails without Developer Mode or elevation, hence the steps after it
#[cfg(windows)]
fn symlink(src: &Path, dst: &Path) -> std::io::Result<()> {
  std::os::windows::fs::symlink_file(src, dst)
}
const STEPS: [Step; 3] = [
  ("symlink", symlink),
  ("hardlink", |src, dst| std::fs::hard_link(src, dst)),
  ("copy", |src, dst| std::fs::copy(src, dst).map(|_| ())),
];

// The file at src put at dst by the first of `steps` that works: the name of that step, or why the last failed. Only
// from a file, and never over anything at dst (a broken link included), so nothing is overwritten.
// ponytail: a copy that fails part way (a full disk) leaves its part at dst, which a later link steps round
fn link_with(src: &Path, dst: &Path, steps: &[Step]) -> Result<String, String> {
  if !src.is_file() {
    return Err(format!("not a file: {}", src.display()));
  }
  if dst.symlink_metadata().is_ok() {
    return Err(format!("already there: {}", dst.display()));
  }
  let mut why = String::from("no way to link");
  for (name, step) in steps {
    match step(src, dst) {
      Ok(()) => return Ok(name.to_string()),
      Err(e) => why = e.to_string(),
    }
  }
  Err(why)
}

// Both paths where they really are: src with its links followed (so a symbolic link points at the file itself), dst
// as its folder resolves, joined to its own name (so neither a link nor .. leads out of what is checked). Fails for a
// src that is not there, a dst with no file name, or a dst whose folder is not there.
fn resolve(src: &Path, dst: &Path) -> Result<(PathBuf, PathBuf), String> {
  let src = src.canonicalize().map_err(|e| e.to_string())?;
  match (dst.parent(), dst.file_name()) {
    (Some(dir), Some(name)) => Ok((src, dir.canonicalize().map_err(|e| e.to_string())?.join(name))),
    _ => Err(format!("not a file's path: {}", dst.display())),
  }
}

// A video, picture or song linked into a folder project's media folder (see link_with), which the fs plugin cannot do.
// Only between two paths the app has been granted, each checked where it really is (see resolve): src by the dialog or
// drop that picked it, dst by the projects folder. Async, so a copy runs off the main thread.
#[tauri::command]
async fn link_media<R: Runtime>(app: tauri::AppHandle<R>, src: PathBuf, dst: PathBuf) -> Result<String, String> {
  let (src, dst) = resolve(&src, &dst)?;
  let scope = app.fs_scope();
  if !scope.is_allowed(&src) || !scope.is_allowed(&dst) {
    return Err("not allowed".to_string());
  }
  link_with(&src, &dst, &STEPS)
}

// The desktop app: the web interface in a window, with the system's file dialogs and access to the files picked in
// them or dropped on the window, and to the projects folder chosen (and to nothing else; see capabilities/default.json).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  app(tauri::Builder::default()).run(tauri::generate_context!()).expect("error while running desin");
}

// The app run() runs, on any runtime: its plugins, link_media and the drop grant (the test drives it on Tauri's mock
// runtime, in tests/ipc.rs).
pub fn app<R: Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
  builder
    .invoke_handler(tauri::generate_handler![link_media])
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
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::{fs, io, path::PathBuf};

  // a new folder of the test's own, under the system's temporary folder, holding a.mp4; removed when the test ends
  struct Folder(PathBuf);
  impl Drop for Folder {
    fn drop(&mut self) {
      let _ = fs::remove_dir_all(&self.0);
    }
  }
  impl std::ops::Deref for Folder {
    type Target = Path;
    fn deref(&self) -> &Path {
      &self.0
    }
  }
  fn folder(name: &str) -> Folder {
    let dir = std::env::temp_dir().join(format!("desin-link-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("a.mp4"), "a").unwrap();
    Folder(dir)
  }

  #[test]
  fn both_paths_where_they_really_are() {
    let dir = folder("resolve");
    let real = dir.canonicalize().unwrap();
    fs::create_dir(dir.join("media")).unwrap();
    assert_eq!(resolve(&dir.join("a.mp4"), &dir.join("media/b.mp4")), Ok((real.join("a.mp4"), real.join("media/b.mp4"))));
    // .. is resolved, so the scope sees where the link would go
    assert_eq!(resolve(&dir.join("a.mp4"), &dir.join("media/../b.mp4")).unwrap().1, real.join("b.mp4"));
    // no file name, a folder that is not there, a file that is not there
    assert!(resolve(&dir.join("a.mp4"), &dir.join("media/..")).is_err());
    assert!(resolve(&dir.join("a.mp4"), Path::new("/")).is_err());
    assert!(resolve(&dir.join("a.mp4"), &dir.join("gone/b.mp4")).is_err());
    assert!(resolve(&dir.join("gone.mp4"), &dir.join("media/b.mp4")).is_err());
  }

  #[cfg(unix)]
  #[test]
  fn links_followed_to_what_they_lead_to() {
    let dir = folder("resolve-links");
    let real = dir.canonicalize().unwrap();
    fs::create_dir(dir.join("elsewhere")).unwrap();
    std::os::unix::fs::symlink(dir.join("elsewhere"), dir.join("media")).unwrap();   // a media folder that leads out
    std::os::unix::fs::symlink(dir.join("a.mp4"), dir.join("link.mp4")).unwrap();
    assert_eq!(resolve(&dir.join("link.mp4"), &dir.join("media/b.mp4")), Ok((real.join("a.mp4"), real.join("elsewhere/b.mp4"))));
  }

  #[cfg(unix)]
  #[test]
  fn a_symbolic_link_first() {
    let dir = folder("symlink");
    assert_eq!(link_with(&dir.join("a.mp4"), &dir.join("b.mp4"), &STEPS), Ok("symlink".to_string()));
    assert!(dir.join("b.mp4").symlink_metadata().unwrap().file_type().is_symlink());
    assert_eq!(fs::read(dir.join("b.mp4")).unwrap(), b"a");
  }

  #[test]
  fn never_over_what_is_there() {
    let dir = folder("exists");
    fs::write(dir.join("b.mp4"), "b").unwrap();
    assert!(link_with(&dir.join("a.mp4"), &dir.join("b.mp4"), &STEPS).is_err());
    assert_eq!(fs::read(dir.join("b.mp4")).unwrap(), b"b");
    // nor over a broken link
    #[cfg(unix)]
    {
      std::os::unix::fs::symlink(dir.join("gone.mp4"), dir.join("c.mp4")).unwrap();
      assert!(link_with(&dir.join("a.mp4"), &dir.join("c.mp4"), &STEPS).is_err());
    }
  }

  #[test]
  fn only_from_a_file() {
    let dir = folder("missing");
    assert!(link_with(&dir.join("gone.mp4"), &dir.join("b.mp4"), &STEPS).is_err());
    assert!(link_with(&dir, &dir.join("b.mp4"), &STEPS).is_err());   // a folder
    assert!(dir.join("b.mp4").symlink_metadata().is_err());
  }

  #[test]
  fn a_copy_when_neither_link_can_be_made() {
    let dir = folder("copy");
    let refuse: Step = ("never", |_, _| Err(io::Error::other("refused")));
    let steps = [("symlink", refuse.1), ("hardlink", refuse.1), STEPS[2]];
    assert_eq!(link_with(&dir.join("a.mp4"), &dir.join("b.mp4"), &steps), Ok("copy".to_string()));
    assert!(!dir.join("b.mp4").symlink_metadata().unwrap().file_type().is_symlink());
    assert_eq!(fs::read(dir.join("b.mp4")).unwrap(), b"a");
    // and the hard link before the copy
    let steps = [("symlink", refuse.1), STEPS[1], STEPS[2]];
    assert_eq!(link_with(&dir.join("a.mp4"), &dir.join("c.mp4"), &steps), Ok("hardlink".to_string()));
    // none works: why the last did not
    assert_eq!(link_with(&dir.join("a.mp4"), &dir.join("d.mp4"), &[refuse]), Err("refused".to_string()));
  }
}
