// The desktop app (Tauri): the system's file dialogs, files read and written where they are on disk, the window's
// title, files dropped on the window, recent projects, a library that leaves its files where they are, and project
// folders.
import {
  baseName, folderOf, inMedia, join, linkNames, listed, nameProblem, namedAfterFolder, projectFile, type FolderProject, type NameProblem,
} from './folders';
import { extensions, isItem, typeOf, type Backend, type Item } from './library';

// A desktop build (Tauri sets TAURI_ENV_PLATFORM for the commands that build it) running in the app. A web build has
// it unset: every branch below that loads a Tauri module is dead there, and the build leaves the modules out.
export const isDesktop: boolean = !!import.meta.env.TAURI_ENV_PLATFORM && !!(globalThis as { isTauri?: boolean }).isTauri;

async function tauri() {
  if (!import.meta.env.TAURI_ENV_PLATFORM) throw new Error('not the desktop app');
  const [dialog, fs, window, webview, core] = await Promise.all([
    import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs'), import('@tauri-apps/api/window'), import('@tauri-apps/api/webview'),
    import('@tauri-apps/api/core'),
  ]);
  return { dialog, fs, window, webview, core };
}

// a path's file name, the folder it is in, and a name given another extension (in folders.ts, which also needs them)
export { baseName, folderOf, withExt } from './folders';

// what the open dialogs offer
export type Choice = 'project' | 'source' | 'song' | 'library';
const OPEN: Record<Choice, { name: string; extensions: string[] }> = {
  project: { name: 'Projects', extensions: ['desin', 'json'] },
  source: { name: 'Videos and pictures', extensions: extensions('video', 'picture') },
  song: { name: 'Songs', extensions: extensions('song') },
  library: { name: 'Videos, pictures and songs', extensions: extensions('video', 'picture', 'song') },
};

// the paths picked in the system's open dialog: several for the library, else at most one; none when cancelled
export async function pick(what: Choice): Promise<string[]> {
  const chosen = await (await tauri()).dialog.open({ multiple: what === 'library', filters: [OPEN[what]] });
  return chosen === null ? [] : [chosen].flat();
}
// Where the system's save dialog says to save, offering `path` (a name or a whole path), whose extension the file
// keeps; null when cancelled. The dialog lets the app write there, and only there.
export async function pickSave(path: string): Promise<string | null> {
  const ext = path.slice(path.lastIndexOf('.') + 1);
  return (await tauri()).dialog.save({ defaultPath: path, filters: [{ name: ext, extensions: [ext] }] });
}

// what the library and readPath need of the fs plugin
interface Disk { exists(path: string): Promise<boolean>; readFile(path: string): Promise<Uint8Array<ArrayBuffer>> }
const disk = async (): Promise<Disk> => (await tauri()).fs;
const paths = new WeakMap<File, string>();
// where a file was read from on disk; undefined for any other (the demo, a file from the page)
export const pathOf = (file: File): string | undefined => paths.get(file);
// A file on disk as a File, typed by its extension and remembered with its path. A path is readable once the person
// has picked it in a dialog or dropped it on the window (on this machine, in any launch); otherwise this rejects.
// ponytail: the whole file is read into memory, so a video of some gigabytes may not load; reading it through the
// asset protocol (convertFileSrc), streamed, lifts that ceiling
// `name`: the File's own, for a file read through a link named otherwise (see linkMedia).
export async function readPath(path: string, fs = disk, name = baseName(path)): Promise<File> {
  const file = new File([await (await fs()).readFile(path)], name, { type: typeOf(path) });
  paths.set(file, path);
  return file;
}
export async function writePath(path: string, blob: Blob): Promise<void> {
  await (await tauri()).fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
}

// the window's title: a folder project's name, else the project file's name, or the app's when it has none
export async function setTitle(path: string | null, folder = false): Promise<void> {
  await (await tauri()).window.getCurrentWindow().setTitle(path ? baseName(folder ? folderOf(path) : path) : 'desin');
}

// What the window hears of a drag, in place of the page: its enter, drop and leave, with the paths of the files dragged
// in from outside (which the page would get without paths); a drag inside the page comes with none. Returns the
// function that stops listening.
export function listenDrops(heard: (type: 'enter' | 'drop' | 'leave', paths: string[]) => void): () => void {
  const listening = tauri().then(({ webview }) => webview.getCurrentWebview().onDragDropEvent(({ payload: e }) => {
    if (e.type !== 'over') heard(e.type, e.type === 'leave' ? [] : e.paths);
  }));
  return () => { void listening.then((stop) => stop()); };
}

// a path no longer than the project file allows
const isPath = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 4096;
// a project opened or saved goes to the front of the recent list, once; the list keeps the newest 8
export const remember = (list: string[], path: string): string[] => [path, ...list.filter((p) => p !== path)].slice(0, 8);
// the recent list as kept in the app's storage; anything but a list of paths reads as none
export function readRecent(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem('desin.recent') ?? '[]');
    return Array.isArray(v) ? v.filter(isPath).slice(0, 8) : [];
  } catch { return []; }
}
export function writeRecent(list: string[]): void {
  try { localStorage.setItem('desin.recent', JSON.stringify(list)); } catch { /* full or blocked: kept for this session */ }
}

// The library's items, each with the path of its file, in the app's storage under desin.library: nothing is copied.
// ponytail: thumbnails included, the list lives in localStorage (about 5 MB, some hundreds of items); a JSON file in the
// app's data folder lifts that, at the cost of a data-folder scope
type OnDisk = Item & { path: string };
function kept(): OnDisk[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem('desin.library') ?? '[]');
    return Array.isArray(v) ? v.filter((i) => isItem(i) && isPath((i as Partial<OnDisk>).path)) : [];
  } catch { return []; }
}
const keep = (items: OnDisk[]) => localStorage.setItem('desin.library', JSON.stringify(items));   // throws when full
// Only a file the app read from disk can be kept (its path is known). Listing drops for good an item whose file has
// gone; one that cannot be checked (the app's access to it lost) is left out of the list but kept.
export function diskLibrary(fs = disk): Backend {
  return {
    async list() {
      const all = kept(), f = await fs();
      const here = await Promise.all(all.map((i) => f.exists(i.path).catch(() => null)));
      const left = all.filter((_, k) => here[k] !== false);
      if (left.length < all.length) try { keep(left); } catch { /* dropped again next time */ }
      return all.filter((_, k) => here[k]);
    },
    async put(item, file) {
      const path = pathOf(file);
      if (!path) throw new Error(`${file.name} is not a file on disk`);
      keep([...kept().filter((i) => i.id !== item.id), { ...item, path }]);
    },
    async file(id) {
      const item = kept().find((i) => i.id === id);
      return item ? readPath(item.path, fs) : null;
    },
    async remove(id) { keep(kept().filter((i) => i.id !== id)); },
  };
}

// Project folders (the rules are in folders.ts). The projects folder is picked once in the system's folder dialog,
// which lets the app read and write it and everything under it (kept across launches, as a picked file is); its path
// is in the app's storage under desin.projects. What the folders need of the fs plugin:
interface Dirs {
  readDir(path: string): Promise<{ name: string; isDirectory: boolean }[]>;
  stat(path: string): Promise<{ isFile: boolean; isDirectory: boolean; mtime: Date | null; dev: number | null; ino: number | null }>;
  mkdir(path: string): Promise<void>;
}
const dirs = async (): Promise<Dirs> => (await tauri()).fs;
// null when cancelled
export async function pickFolder(): Promise<string | null> {
  return (await tauri()).dialog.open({ directory: true, recursive: true });
}
export function readProjectsFolder(): string | null {
  try {
    const v = localStorage.getItem('desin.projects');
    return isPath(v) ? v : null;
  } catch { return null; }
}
export function writeProjectsFolder(path: string): void {
  try { localStorage.setItem('desin.projects', path); } catch { /* full or blocked: kept for this session */ }
}

// the projects folder's projects, newest first: its folders holding a project file named after them and a media folder
export async function listProjects(folder: string, fs = dirs): Promise<FolderProject[]> {
  const f = await fs();
  const found = (await f.readDir(folder)).filter((e) => e.isDirectory).map(async ({ name }) => {
    const [file, media] = await Promise.all([f.stat(projectFile(folder, name)), f.stat(join(folder, name, 'media'))]).catch(() => []);
    return { name, changed: file?.isFile && media?.isDirectory ? file.mtime?.getTime() ?? 0 : null };
  });
  return listed(folder, await Promise.all(found));
}
// every file in a folder and the folders in it, as a page's folder input gives them (a link to a folder is not followed)
export async function filesIn(folder: string, fs = dirs): Promise<string[]> {
  const entries = await (await fs()).readDir(folder);
  return (await Promise.all(entries.map((e) => (e.isDirectory ? filesIn(join(folder, e.name), fs) : [join(folder, e.name)])))).flat();
}
// a project file named after its folder, which has a media folder; one that cannot be checked (outside the app's reach) is not
export async function isFolderProject(path: string, fs = dirs): Promise<boolean> {
  if (!namedAfterFolder(path)) return false;
  return (await fs()).stat(join(folderOf(path), 'media')).then((s) => s.isDirectory, () => false);
}
// A new project's folders, <name>/ (trimmed) in the projects folder with its media/ and exports/; or why the name
// cannot be used, and then nothing is made. Throws when the disk refuses.
export async function makeProject(folder: string, name: string, fs = dirs): Promise<NameProblem | null> {
  const f = await fs();
  const problem = nameProblem(name, (await f.readDir(folder)).map((e) => e.name));
  if (problem) return problem;
  const at = join(folder, name.trim());
  await f.mkdir(at);   // not recursive: fails if one was made there meanwhile
  await f.mkdir(join(at, 'media'));
  await f.mkdir(join(at, 'exports'));
  return null;
}

// What a file read from disk is called inside a folder project (whose file is `project`): media/<name>. One in the
// media folder already is used where it is. Another is linked there under its own name (the app's link_media: a
// symbolic link, else a hard link, else a copy), unless a name it would take is that same file already, which is used
// instead; a name taken by another file is stepped round (see linkNames). From then on the file counts as read from
// its link, so it is found in place the next time. Throws when it cannot be linked.
// ponytail: "the same file" is the same device and inode, which Windows does not give: there a file added again in a
// later session is linked again, numbered
export async function linkMedia(file: File, project: string, fs = dirs, link = linkFile): Promise<string> {
  const src = pathOf(file);
  if (!src) throw new Error(`${file.name} is not a file on disk`);
  const here = inMedia(project, src);
  if (here) return here;
  const f = await fs(), dir = join(folderOf(project), 'media');
  const [entries, from] = await Promise.all([f.readDir(dir), f.stat(src).catch(() => null)]);
  const names = linkNames(baseName(src), entries.map((e) => e.name));
  const same = (name: string) => f.stat(join(dir, name)).then((s) => from?.ino != null && s.ino === from.ino && s.dev === from.dev, () => false);
  let name = names[names.length - 1];
  for (const taken of names.slice(0, -1)) if (await same(taken)) { name = taken; break; }
  if (name === names[names.length - 1]) await link(src, join(dir, name));
  paths.set(file, join(dir, name));
  return `media/${name}`;
}
// how it linked: "symlink", "hardlink" or "copy"
const linkFile = async (src: string, dst: string): Promise<string> => (await tauri()).core.invoke<string>('link_media', { src, dst });
