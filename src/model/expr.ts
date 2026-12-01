// The code node's formula language: a tokenizer and a recursive-descent parser that build a tree of closures.
// A formula comes from any project file, so this never hands text to eval or new Function, and every name is
// looked up in the fixed tables below (Maps, so nothing inherited from Object can be reached).

// uses: the variables the formula reads
export type Compiled = { ok: true; run(vars: Record<string, number>): number; uses: ReadonlySet<string> } | { ok: false; error: string };
type Fn = (vars: Record<string, number>) => number;

export const MAX_CODE = 2000;

// the random node's hash: a value in 0..1 for each whole n and seed
export function randomAt(n: number, seed: number): number {
  let h = Math.imul(Math.floor(n) | 0, 0x9e3779b1) ^ Math.imul((seed | 0) + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const VARS = new Set(['a', 'b', 'c', 'd', 't', 'beat', 'progress', 'bpm', 'kick', 'snare', 'hat']);
const FUNCS = new Map<string, (...x: number[]) => number>(Object.entries({
  sin: (x: number) => Math.sin(x),
  cos: (x: number) => Math.cos(x),
  abs: (x: number) => Math.abs(x),
  min: (x: number, y: number) => Math.min(x, y),
  max: (x: number, y: number) => Math.max(x, y),
  floor: (x: number) => Math.floor(x),
  fract: (x: number) => x - Math.floor(x),
  mod: (x: number, y: number) => x - y * Math.floor(x / y),
  pow: (x: number, y: number) => Math.pow(x, y),
  sqrt: (x: number) => Math.sqrt(x),
  clamp: (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi),
  mix: (x: number, y: number, a: number) => x + (y - x) * a,
  step: (edge: number, x: number) => (x < edge ? 0 : 1),
  smoothstep: (e0: number, e1: number, x: number) => {
    const k = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return k * k * (3 - 2 * k);
  },
  random: (n: number) => randomAt(n, 0),
}));
const BINARY: Record<string, (x: number, y: number) => number> = {
  '||': (x, y) => (x || y ? 1 : 0), '&&': (x, y) => (x && y ? 1 : 0),
  '==': (x, y) => (x === y ? 1 : 0), '!=': (x, y) => (x !== y ? 1 : 0),
  '<': (x, y) => (x < y ? 1 : 0), '>': (x, y) => (x > y ? 1 : 0), '<=': (x, y) => (x <= y ? 1 : 0), '>=': (x, y) => (x >= y ? 1 : 0),
  '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y, '%': (x, y) => x % y,
};
// loosest first
const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
const TOKEN = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([a-z_]\w*)|(<=|>=|==|!=|&&|\|\||[-+*/%!<>?:(),]))/iy;

const MISSING = { ')': 'missing bracket', ':': 'missing colon', ',': 'missing comma' };

class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why); };

function tokenize(code: string): string[] {
  const out: string[] = [];
  const end = code.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const m = TOKEN.exec(code) ?? refuse('bad symbol');
    out.push(m[1] ?? m[2] ?? m[3]);
  }
  return out;
}

function parse(code: string, uses: Set<string>): Fn {
  const toks = tokenize(code);
  if (!toks.length) refuse('empty');
  let i = 0;
  const expect = (tok: ')' | ':' | ',') => { if (toks[i++] !== tok) refuse(MISSING[tok]); };

  const ternary = (): Fn => {
    const cond = binary(0);
    if (toks[i] !== '?') return cond;
    i++;
    const yes = ternary();
    expect(':');
    const no = ternary();
    return (v) => (cond(v) ? yes(v) : no(v));
  };
  const binary = (level: number): Fn => {
    if (level === LEVELS.length) return unary();
    let left = binary(level + 1);
    while (LEVELS[level].includes(toks[i])) {
      const op = BINARY[toks[i++]];
      const l = left, r = binary(level + 1);
      left = (v) => op(l(v), r(v));
    }
    return left;
  };
  const unary = (): Fn => {
    if (toks[i] === '-') { i++; const f = unary(); return (v) => -f(v); }
    if (toks[i] === '!') { i++; const f = unary(); return (v) => (f(v) ? 0 : 1); }
    return primary();
  };
  const primary = (): Fn => {
    const tok = toks[i++];
    if (tok === undefined) return refuse('unfinished');
    if (tok === '(') { const f = ternary(); expect(')'); return f; }
    if (/^[\d.]/.test(tok)) { const n = Number(tok); return () => n; }
    if (!/^[a-z_]/i.test(tok)) return refuse('unexpected symbol');
    if (toks[i] === '(') {
      const fn = FUNCS.get(tok) ?? refuse('unknown name');
      i++;
      const args: Fn[] = [];
      while (i < toks.length && toks[i] !== ')') {
        if (args.length) expect(',');
        args.push(ternary());
      }
      expect(')');
      if (args.length !== fn.length) refuse('wrong count');
      const [x, y, z] = args;
      return args.length === 1 ? (v) => fn(x(v)) : args.length === 2 ? (v) => fn(x(v), y(v)) : (v) => fn(x(v), y(v), z(v));
    }
    if (tok === 'pi') return () => Math.PI;
    if (!VARS.has(tok)) refuse('unknown name');
    uses.add(tok);
    return (v) => v[tok] ?? 0;
  };

  const f = ternary();
  if (i < toks.length) refuse('unexpected symbol');
  return f;
}

// ponytail: the cache forgets everything past 500 formulas (typing makes one per keystroke); an LRU if that ever shows
const cache = new Map<string, Compiled>();

export function compile(code: string): Compiled {
  let c = cache.get(code);
  if (c) return c;
  try {
    if (code.length > MAX_CODE) refuse('too long');
    const uses = new Set<string>();
    c = { ok: true, run: parse(code, uses), uses };
  } catch (e) {
    // a stack overflow from a very deeply nested formula is refused like any other
    if (!(e instanceof Refused || e instanceof RangeError)) throw e;
    c = { ok: false, error: e instanceof Refused ? e.message : 'too deep' };
  }
  if (cache.size >= 500) cache.clear();
  cache.set(code, c);
  return c;
}
