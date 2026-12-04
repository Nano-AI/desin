import { compile, MAX_CODE, renameIn, type Compiled } from './expr';
import { MAX_NODES } from './graph';   // graph imports this file too; both read the other's names only inside functions
import { builtins, drivesOf, type Drive } from './params';
import type { GraphNode, Project, Timing } from './types';

// A text node's template: lines of text with holes in them, {formula} for the formula's value as a whole number, or
// {formula:N} with N decimals, 0 to 4. A formula is the code node's language, reading the built-ins and the node's own
// variables. A hole ends at the first } on its line, so holes never nest and hold no loop (a loop's body is in { });
// a { with no } after it on its line is plain text. A hole past the sixteenth shows ?.
export const TEMPLATE = 'BPM {bpm}\nBAR {floor(bar) + 1}';
const MAX_LINES = 12, MAX_LINE = 64, MAX_HOLES = 16;
const HOLE = /\{([^{}\n]*)\}/g;
// a formula, then : and a digit 0 to 4 if it ends so; `a ? 1 : 2` has a space after its colon, and stays a formula.
// s: a hole may hold \r, U+2028 or U+2029, which . would not match otherwise; the formula reads them as space
const DECIMALS = /^(.*?)(?::([0-4]))?$/s;

// a line: plain text, a hole's compiled formula and decimals, or '?' for a hole that does not compile
type Part = string | { f: Compiled & { ok: true }; decimals: number };

// ponytail: forgets every template past one per node a project can hold (typing makes one per keystroke); an LRU if
// that ever shows
const read = new Map<string, Part[][]>();
// The template's first 12 lines cut into parts, each hole compiled: once per template and set of variable names.
function parts(text: string, vars: readonly string[]): Part[][] {
  const key = `${vars.join(' ')}\n${text}`;   // no valid name holds a space or a line break
  let lines = read.get(key);
  if (lines) return lines;
  let holes = 0;
  lines = text.slice(0, MAX_CODE).split('\n', MAX_LINES).map((line) => {
    const out: Part[] = [];
    let from = 0;
    for (const m of line.matchAll(HOLE)) {
      out.push(line.slice(from, m.index));
      from = m.index + m[0].length;
      const [, formula, decimals] = DECIMALS.exec(m[1])!;
      const f = ++holes > MAX_HOLES ? null : compile(formula, vars);
      out.push(f?.ok ? { f, decimals: Number(decimals ?? 0) } : '?');
    }
    out.push(line.slice(from));
    return out;
  });
  if (read.size >= MAX_NODES) read.clear();
  read.set(key, lines);
  return lines;
}

// a value as the hole shows it; no minus on one that rounds to 0
function shown(v: number, decimals: number): string {
  if (!Number.isFinite(v)) return '?';
  const s = v.toFixed(decimals);
  return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
}

// What a text node shows at time t: its template with each hole's value, at most 12 lines of 64 characters, then only
// the first round(type * count) of those characters (line breaks not counted). Pure; a hole that does not compile, or
// whose value is not a number, shows ?. The node is read from project, if it is there, for its sliders and variables.
export function textAt(node: GraphNode, project: Project, t: number, timing: Timing): string {
  const vars = node.vars ?? [];
  const drives: Record<string, Drive | undefined> = project.nodes[node.id] ? drivesOf(project, node.id, t, timing) : {};
  const values = builtins(project, t, timing);
  for (const name of vars) values[name] = drives[name]?.value ?? 0;
  const lines = parts(node.text ?? '', vars).map((line) =>
    [...line.map((p) => (typeof p === 'string' ? p : shown(p.f.run(values), p.decimals))).join('')].slice(0, MAX_LINE));
  let left = Math.round((drives.type?.value ?? 1) * lines.reduce((n, l) => n + l.length, 0));
  return lines.map((l) => { const s = l.slice(0, Math.max(0, left)).join(''); left -= l.length; return s; }).join('\n');
}

// Renaming a text node's variable renames it in the holes only; the holes' text, for what a rename would merge with.
export const renameInHoles = (text: string, from: string, to: string): string => text.replace(HOLE, (h) => renameIn(h, from, to));
export const holesIn = (text: string): string => (text.match(HOLE) ?? []).join('\n');
