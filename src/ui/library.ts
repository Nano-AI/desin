// The media library: every video, picture and song the person has loaded, kept in the browser to use again. The demo
// pair is listed with them but never stored.
export type Kind = 'video' | 'picture' | 'song';
// seconds: 0 for a picture; thumb: a small JPEG data URL for a video or picture, null for a song; set: the folder it was
// added from with Add folder (a genre's footage, say), which shuffle can draw from alone; none for any added otherwise
export interface Item {
  id: string; name: string; kind: Kind; size: number; added: number; seconds: number; thumb: string | null; demo?: true; set?: string;
}

// The type of a file by its extension, for the videos, pictures and songs the app takes: what a file with no type is
// taken for, the type the desktop app gives a file it reads from disk (WebKit plays a video only with its type), and
// what its open dialogs offer.
const MIME = new Map([
  ['mp4', 'video/mp4'], ['m4v', 'video/mp4'], ['mov', 'video/quicktime'], ['webm', 'video/webm'], ['mkv', 'video/x-matroska'],
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'], ['webp', 'image/webp'], ['avif', 'image/avif'],
  ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['m4a', 'audio/mp4'], ['aac', 'audio/aac'], ['ogg', 'audio/ogg'], ['opus', 'audio/ogg'],
  ['flac', 'audio/flac'],
]);
export const typeOf = (name: string): string => MIME.get(/\.([^./\\]+)$/.exec(name)?.[1].toLowerCase() ?? '') ?? '';
const TYPE = new Map<string, Kind>([['video', 'video'], ['image', 'picture'], ['audio', 'song']]);
// what a file is: by its type, or by its name when it has none (a browser gives some .webm files no type)
export function kindOf(file: { name: string; type: string }): Kind | null {
  return TYPE.get((file.type || typeOf(file.name)).split('/')[0]) ?? null;
}
// the extensions of the files of these kinds
export const extensions = (...kinds: Kind[]): string[] => [...MIME].filter(([, t]) => kinds.includes(TYPE.get(t.split('/')[0])!)).map(([e]) => e);
// two files with the same name and size are the same item; a demo item's id starts with a letter, so never one of these
export const idOf = (name: string, size: number): string => `${size}:${name}`;
// the demo items first, then the newest first
export const order = (items: Item[]): Item[] => [...items].sort((a, b) => Number(!!b.demo) - Number(!!a.demo) || b.added - a.added);
// a set's name as kept: at most 80 characters
export const SET_LENGTH = 80;
// The drawer's groups: the items in no set first (null), then each set by name, the items in each in the order given;
// a group with no items is not one.
export function grouped(items: Item[]): { set: string | null; items: Item[] }[] {
  const sets = [...new Set(items.flatMap((i) => (i.set === undefined ? [] : [i.set])))].sort((a, b) => a.localeCompare(b));
  return [null, ...sets].map((set) => ({ set, items: items.filter((i) => (i.set ?? null) === set) })).filter((g) => g.items.length);
}
// the sets shuffle can draw from: those holding a video, by name
export const videoSets = (items: Item[]): string[] => grouped(items.filter((i) => i.kind === 'video')).flatMap((g) => (g.set === null ? [] : [g.set]));

// A row read back from storage, checked field by field before it is used: a stored item is never a demo one, its
// thumbnail is a picture made here, and its set, where it has one (rows kept before sets have none), a name of 1 to 80
// characters. A row that is not one is skipped.
const KINDS = new Set<unknown>(['video', 'picture', 'song']);
export function isItem(v: unknown): v is Item {
  const i = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return typeof i.id === 'string' && typeof i.name === 'string' && KINDS.has(i.kind)
    && [i.size, i.added, i.seconds].every((n) => typeof n === 'number' && Number.isFinite(n))
    && (i.thumb === null || (typeof i.thumb === 'string' && i.thumb.startsWith('data:image/'))) && i.demo === undefined
    && (i.set === undefined || (typeof i.set === 'string' && i.set.length > 0 && i.set.length <= SET_LENGTH));
}

// the type a drag out of the drawer carries an item's id under
export const MEDIA = 'application/x-desin-media';

export interface Backend { list(): Promise<Item[]>; put(item: Item, file: File): Promise<void>; file(id: string): Promise<File | null>; remove(id: string): Promise<void> }

// IndexedDB: the database `desin`, its object store `media`, each record an item and its file, keyed by the item's id
let opened: Promise<IDBDatabase> | undefined;
const db = () => opened ??= new Promise((resolve, reject) => {
  const open = indexedDB.open('desin', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('media');
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
// one request in a transaction of its own; its result once the transaction has finished
async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const t = (await db()).transaction('media', mode), r = ask(t.objectStore('media'));
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(r.result);
    t.onerror = t.onabort = () => reject(t.error ?? r.error);
  });
}
// a record as read back, checked before use (see isItem)
type Kept = { item?: unknown; file?: unknown } | null | undefined;
let asked = false;
export const browserBackend: Backend = {
  list: async () => (await run<Kept[]>('readonly', (s) => s.getAll())).flatMap((r) => (isItem(r?.item) ? [r.item] : [])),
  async put(item, file) {
    await run('readwrite', (s) => s.put({ item, file }, item.id));
    // the first time something is stored, the browser is asked to keep it when space runs low; a refusal changes nothing
    if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); }
  },
  async file(id) {
    const r = await run<Kept>('readonly', (s) => s.get(id));
    return isItem(r?.item) && r.file instanceof File ? r.file : null;
  },
  async remove(id) { await run('readwrite', (s) => s.delete(id)); },
};

// where the library is kept; the desktop app supplies its own
export let backend: Backend = browserBackend;
export function setBackend(b: Backend): void { backend = b; }

// `start` done, then the element's `event`; its error rejects, as does nothing within 10 s
export const once = (el: HTMLElement, event: string, start: () => void) => new Promise<void>((resolve, reject) => {
  el.addEventListener(event, () => resolve(), { once: true });
  el.addEventListener('error', () => reject(new Error(event)), { once: true });
  setTimeout(() => reject(new Error(event)), 10_000);
  start();
});
// a picture at most 160 px wide, as a JPEG
function thumb(el: CanvasImageSource, w: number, h: number): string {
  if (!(w > 0 && h > 0)) throw new Error('no picture');
  const c = document.createElement('canvas');
  c.width = Math.min(160, w); c.height = Math.max(1, Math.round((h * c.width) / w));
  c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg');
}
// What the drawer shows of a file (or a URL): a video's length and its frame at one second, or the middle if it is
// shorter; a picture's thumbnail; a song's length. What this browser cannot read (an odd codec) gets no length and no
// thumbnail.
export async function measure(src: Blob | string, kind: Kind): Promise<Pick<Item, 'seconds' | 'thumb'>> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  let el: HTMLMediaElement | null = null;
  try {
    if (kind === 'picture') {
      const img = document.createElement('img');
      await once(img, 'load', () => { img.src = url; });
      return { seconds: 0, thumb: thumb(img, img.naturalWidth, img.naturalHeight) };
    }
    const m = el = document.createElement(kind === 'video' ? 'video' : 'audio');
    m.muted = true; m.preload = 'auto';
    await once(m, 'loadedmetadata', () => { m.src = url; });
    const seconds = Number.isFinite(m.duration) ? m.duration : 0;
    if (kind === 'song') return { seconds, thumb: null };
    const v = m as HTMLVideoElement;
    await once(v, 'seeked', () => { v.currentTime = Math.min(1, seconds > 0 ? seconds / 2 : 1); });
    return { seconds, thumb: thumb(v, v.videoWidth, v.videoHeight) };
  } catch {
    return { seconds: 0, thumb: null };
  } finally {
    if (el) { el.removeAttribute('src'); el.load(); }   // lets its decoder go
    if (url !== src) URL.revokeObjectURL(url);
  }
}
