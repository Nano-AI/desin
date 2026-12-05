// The desktop app's project folders as pure rules (src/ui/desktop.ts does the disk work): a project is a folder
// <name>/ holding <name>.desin, media/ and exports/. Here: paths, a new project's name, the list of a projects
// folder, and the names media links take.

const cut = (path: string) => Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
// a path's file name, and the folder it is in
export const baseName = (path: string): string => path.slice(cut(path) + 1);
export const folderOf = (path: string): string => path.slice(0, Math.max(1, cut(path)));
// a file name or path with its extension (the last) replaced by ext, or ext added where it has none
export const withExt = (path: string, ext: string): string => path.replace(/(\.[^./\\]*)?$/, `.${ext}`);

// names joined onto a folder with the folder's own separator: a backslash where it has one (Windows), else a slash
export const join = (folder: string, ...names: string[]): string =>
  [folder.replace(/[\\/]$/, ''), ...names].join(folder.includes('\\') ? '\\' : '/');
// a name split before its extension (the last), which a name that only starts with a dot does not have
const split = (name: string): [string, string] => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
};

// Why a new project cannot be called `name`, or null: trimmed, it is 1 to 80 long (UTF-16 units, so its file's name
// stays under 255 bytes), holds no character a file system refuses, has no dot or space at either end (so is not . or
// ..) and is not a name already in the projects folder (`taken`), in any case.
export type NameProblem = 'length' | 'character' | 'dot' | 'taken';
export function nameProblem(name: string, taken: string[]): NameProblem | null {
  const n = name.trim();
  if (n.length < 1 || n.length > 80) return 'length';
  if (/[/\\:*?"<>|\p{Cc}]/u.test(n)) return 'character';
  if (/^[. ]|[. ]$/.test(n)) return 'dot';
  return taken.some((t) => t.toLowerCase() === n.toLowerCase()) ? 'taken' : null;
}

// a new project's file in the projects folder; a project file is a folder project's when it is named so after the
// folder it is in (and that folder has a media folder, which only the disk can say)
export const projectFile = (folder: string, name: string): string => join(folder, name, `${name}.desin`);
export const namedAfterFolder = (path: string): boolean => cut(path) > 0 && baseName(path) === `${baseName(folderOf(path))}.desin`;

// A media path as a project file at `file` names it, made whole: one that is not absolute (a folder project's
// media/<name>, always with forward slashes) is inside the project file's folder.
export const resolveMedia = (file: string, path: string): string =>
  /^([a-zA-Z]:)?[\\/]/.test(path) ? path : join(folderOf(file), ...path.split('/'));
// the path inside a folder project (its file at `file`) of a file already in its media folder; null for any other
export const inMedia = (file: string, path: string): string | null =>
  folderOf(path) === join(folderOf(file), 'media') ? `media/${baseName(path)}` : null;
// whether a folder project's media path is a link to a file called `name`: by that name, or numbered (see linkNames)
export function linksTo(path: string, name: string): boolean {
  const [stem, ext] = split(name.toLowerCase()), base = /^media\/[^/\\]+$/.test(path) ? path.slice(6).toLowerCase() : '';
  return base === stem + ext || (base.startsWith(`${stem} `) && base.endsWith(ext) && /^ [1-9]\d*$/.test(base.slice(stem.length, base.length - ext.length)));
}
// The names a link to a file called `name` may take in a media folder holding `taken`, in turn: its own, then " 2",
// " 3" ... before its extension. Each one taken is given as it is spelt there (to be reused if it is that same file);
// the last is the first free one. Compared without regard to case, as macOS and Windows compare names.
export function linkNames(name: string, taken: string[]): string[] {
  const has = new Map(taken.map((t) => [t.toLowerCase(), t])), [stem, ext] = split(name), names: string[] = [];
  // each name but the last is a different one of `taken`, so this stops by taken.length + 1
  for (let next = name; ; next = `${stem} ${names.length + 1}${ext}`) {
    const there = has.get(next.toLowerCase());
    names.push(there ?? next);
    if (there === undefined) return names;
  }
}

// A projects folder's list: of the folders in it, those found to hold a project (with the time its file last
// changed; null for one that does not), newest first, a tie by name.
export interface FolderProject { name: string; path: string; changed: number }
export const listed = (folder: string, found: { name: string; changed: number | null }[]): FolderProject[] =>
  found.flatMap(({ name, changed }) => (changed === null ? [] : [{ name, path: projectFile(folder, name), changed }]))
    .sort((a, b) => b.changed - a.changed || (a.name < b.name ? -1 : 1));

// where a folder project's export or snapshot is offered: its exports folder, under the project's name
export const exportPath = (file: string, ext: string): string => join(folderOf(file), 'exports', withExt(baseName(file), ext));
