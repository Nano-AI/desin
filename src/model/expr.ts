// The code node's formula language: a tokenizer and a recursive-descent parser that build a tree of closures.
// A formula comes from any project file, so this never hands text to eval or new Function, and every name is
// looked up in the fixed tables below (Sets and Maps, so nothing inherited from Object can be reached).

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

const VARS = new Set(['a', 'b', 'c', 'd', 't', 'beat', 'bar', 'progress', 'length', 'bpm', 'kick', 'snare', 'hat']);
const CONSTS = new Map([['pi', Math.PI], ['tau', 2 * Math.PI]]);
// `and` and `or`, read as the signs they stand for. They, `not` and `if` are never names: none is in the tables above
// or FUNCS, and the parser takes `not` and `if` where they belong.
const WORD_OPS = new Map([['and', '&&'], ['or', '||']]);
const fract = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const FUNCS = new Map<string, (...x: number[]) => number>(Object.entries({
  sin: (x: number) => Math.sin(x),
  cos: (x: number) => Math.cos(x),
  tan: (x: number) => Math.tan(x),
  abs: (x: number) => Math.abs(x),
  min: (x: number, y: number) => Math.min(x, y),
  max: (x: number, y: number) => Math.max(x, y),
  floor: (x: number) => Math.floor(x),
  ceil: (x: number) => Math.ceil(x),
  round: (x: number) => Math.round(x),
  sign: (x: number) => Math.sign(x),
  fract,
  mod: (x: number, y: number) => x - y * Math.floor(x / y),
  pow: (x: number, y: number) => Math.pow(x, y),
  sqrt: (x: number) => Math.sqrt(x),
  exp: (x: number) => Math.exp(x),
  log: (x: number) => (x > 0 ? Math.log(x) : 0),
  clamp: (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi),
  mix: (x: number, y: number, a: number) => x + (y - x) * a,
  remap: (x: number, a: number, b: number, c: number, d: number) => (a === b ? c : c + ((x - a) * (d - c)) / (b - a)),
  step: (edge: number, x: number) => (x < edge ? 0 : 1),
  smoothstep: (e0: number, e1: number, x: number) => {
    const k = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return k * k * (3 - 2 * k);
  },
  random: (n: number) => randomAt(n, 0),
  // waves: period 1, 0..1
  saw: (x: number) => fract(x),
  tri: (x: number) => 1 - Math.abs(2 * fract(x) - 1),
  square: (x: number) => (fract(x) < 0.5 ? 1 : 0),
  pulse: (x: number, w: number) => (fract(x) < w ? 1 : 0),
  // random at each whole number, smoothstep-blended between
  noise: (x: number) => {
    const n = Math.floor(x), k = x - n, r = randomAt(n, 0);
    return r + (randomAt(n + 1, 0) - r) * k * k * (3 - 2 * k);
  },
  // eases: x held to 0..1, 0 at 0 and 1 at 1
  easeIn: (x: number) => clamp01(x) ** 3,
  easeOut: (x: number) => 1 - (1 - clamp01(x)) ** 3,
  easeInOut: (x: number) => {
    const k = clamp01(x);
    return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
  },
  bounce: (x: number) => {
    const k = clamp01(x), n = 7.5625, d = 2.75;
    if (k < 1 / d) return n * k * k;
    if (k < 2 / d) return n * (k - 1.5 / d) ** 2 + 0.75;
    if (k < 2.5 / d) return n * (k - 2.25 / d) ** 2 + 0.9375;
    return n * (k - 2.625 / d) ** 2 + 0.984375;
  },
  elastic: (x: number) => {
    const k = clamp01(x);
    return k === 0 || k === 1 ? k : 2 ** (-10 * k) * Math.sin((k * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
}));
// how many arguments a call takes; `if` is not in FUNCS, as it runs only the branch it picks
const arity = (name: string) => (name === 'if' ? 3 : FUNCS.get(name)?.length ?? 0);

// every name a formula may use
export const NAMES: readonly string[] = [...VARS, ...CONSTS.keys(), ...FUNCS.keys(), 'if', 'not', ...WORD_OPS.keys()];
// The word list under the formula box: every name, and the comparison signs, with the text a press puts in (a call's
// brackets and commas, for its arguments).
const GROUPS = {
  inputs: 'a b c d t progress length',
  music: 'beat bar bpm kick snare hat',
  logic: 'if and or not > < >= <= == !=',
  waves: 'sin cos tan saw tri square pulse noise random',
  ease: 'easeIn easeOut easeInOut bounce elastic smoothstep',
  maths: 'abs min max floor ceil round fract mod pow sqrt exp log sign clamp mix step remap pi tau',
};
export const WORDS = (Object.entries(GROUPS) as [keyof typeof GROUPS, string][]).flatMap(([group, words]) => words.split(' ').map((word) => {
  const n = arity(word);
  return { group, word, insert: n ? `${word}(${', '.repeat(n - 1)})` : word };
}));
const BINARY: Record<string, (x: number, y: number) => number> = {
  '||': (x, y) => (x || y ? 1 : 0), '&&': (x, y) => (x && y ? 1 : 0),
  '==': (x, y) => (x === y ? 1 : 0), '!=': (x, y) => (x !== y ? 1 : 0),
  '<': (x, y) => (x < y ? 1 : 0), '>': (x, y) => (x > y ? 1 : 0), '<=': (x, y) => (x <= y ? 1 : 0), '>=': (x, y) => (x >= y ? 1 : 0),
  '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y, '%': (x, y) => x % y,
};
// loosest first; the word `not` binds between `&&` and the comparisons (the sign `!` binds tightly, with unary minus)
const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
const NOT_LEVEL = 2;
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
    out.push(m[1] ?? (m[2] && WORD_OPS.get(m[2])) ?? m[2] ?? m[3]);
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
    if (level === NOT_LEVEL && toks[i] === 'not') { i++; const f = binary(level); return (v) => (f(v) ? 0 : 1); }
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
    // `not` after a sign is never a name; it is a button in the word list, so say how to use it there
    if (tok === 'not') return refuse('put not in brackets');
    if (toks[i] === '(') {
      const fn = tok === 'if' ? null : FUNCS.get(tok) ?? refuse('unknown name');
      i++;
      const args: Fn[] = [];
      while (i < toks.length && toks[i] !== ')') {
        if (args.length) expect(',');
        args.push(ternary());
      }
      expect(')');
      if (args.length !== arity(tok)) refuse('wrong count');
      if (!fn) { const [cond, yes, no] = args; return (v) => (cond(v) ? yes(v) : no(v)); }
      return (v) => fn(...args.map((a) => a(v)));
    }
    const k = CONSTS.get(tok);
    if (k !== undefined) return () => k;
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
