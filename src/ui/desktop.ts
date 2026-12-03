// The desktop app (Tauri): the system's file dialogs, files read and written where they are on disk, the window's
// title, files dropped on the window, recent projects, and a library that leaves its files where they are.
import { extensions, isItem, typeOf, type Backend, type Item } from './library';

// A desktop build (Tauri sets TAURI_ENV_PLATFORM for the commands that build it) running in the app. A web build has
// it unset: every branch below that loads a Tauri module is dead there, and the build leaves the modules out.
export const isDesktop: boolean = !!import.meta.env.TAURI_ENV_PLATFORM && !!(globalThis as { isTauri?: boolean }).isTauri;

async function tauri() {
  if (!import.meta.env.TAURI_ENV_PLATFORM) throw new Error('not the desktop app');
  const [dialog, fs, window, webview] = await Promise.all([
    import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs'), import('@tauri-apps/api/window'), import('@tauri-apps/api/webview'),
  ]);
  return { dialog, fs, window, webview };
}

const cut = (path: string) => Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
// a path's file name, and the folder it is in
export const baseName = (path: string): string => path.slice(cut(path) + 1);
export const folderOf = (path: string): string => path.slice(0, Math.max(1, cut(path)));
// a file name or path with its extension (the last) replaced by ext, or ext added where it has none
export const withExt = (path: string, ext: string): string => path.replace(/(\.[^./\\]*)?$/, `.${ext}`);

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
export async function readPath(path: string, fs = disk): Promise<File> {
  const file = new File([await (await fs()).readFile(path)], baseName(path), { type: typeOf(path) });
  paths.set(file, path);
  return file;
}
export async function writePath(path: string, blob: Blob): Promise<void> {
  await (await tauri()).fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
}

// the window's title: the project file's name, or the app's when it has none
export async function setTitle(path: string | null): Promise<void> {
  await (await tauri()).window.getCurrentWindow().setTitle(path ? baseName(path) : 'desin');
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
