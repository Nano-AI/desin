// The code node's formula language: a tokenizer and a recursive-descent parser that build a tree of closures.
// A formula comes from any project file, so this never hands text to eval or new Function, and every name is
// looked up in the fixed tables below (Sets and Maps, so nothing inherited from Object can be reached), among the
// node's own variables, which validVar has passed, or among the names the script sets, which live in an array by
// slot; a value is read only if it is the run's own. A formula is a small script: lines of `name = value`,
// `name += value`, `for i in 1..8 { ... }` and plain values, the last one's value the result.

// uses: the variables the formula reads; loops: whether it has a for. run's budget: the steps its loops may take, which
// they spend from it (so the caller can read what is left); a run handed none has MAX_STEPS of its own.
// line: where an error is, 1 on; at: the character it starts at
export type Budget = { left: number };
export type Compiled = { ok: true; run(vars: Record<string, number>, budget?: Budget): number; uses: ReadonlySet<string>; loops: boolean }
  | { ok: false; error: string; line: number; at: number };
// a run's own: the values handed in, the script's names by slot, and the budget its loops spend; each run makes its
// own, so a run inside another (a variable worked out from another code node) shares nothing with it
type Run = { vars: Record<string, number>; locals: number[]; budget: Budget };
type Fn = (v: Run) => number;

export const MAX_CODE = 2000;
export const MAX_VARS = 8;
// the most steps a run's loops take, all together: a body run is one step, and one more for each 32 tokens of the body
export const MAX_STEPS = 4096;

// the random node's hash: a value in 0..1 for each whole n and seed
export function randomAt(n: number, seed: number): number {
  let h = Math.imul(Math.floor(n) | 0, 0x9e3779b1) ^ Math.imul((seed | 0) + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const VARS = new Set(['t', 'beat', 'bar', 'progress', 'length', 'bpm', 'kick', 'snare', 'hat']);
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
  within: (x: number, from: number, to: number) => (from <= x && x < to ? 1 : 0),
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
// words the language keeps for itself (for and in: the script's loops)
const KEYWORDS = new Set(['if', 'and', 'or', 'not', 'for', 'in']);

// A name a code node's variable may have: a lowercase word of up to 12 letters, digits and _, not a function's, a
// constant's or a keyword. A built-in variable's name is allowed; the node's variable wins.
export const validVar = (name: string): boolean =>
  /^[a-z][a-z0-9_]{0,11}$/.test(name) && !FUNCS.has(name) && !CONSTS.has(name) && !KEYWORDS.has(name);

// every name a formula may use; exported for the test that keeps the word list below complete
export const NAMES: readonly string[] = [...VARS, ...CONSTS.keys(), ...FUNCS.keys(), 'if', 'not', ...WORD_OPS.keys()];
// The word list under the formula box: every name, and the comparison signs, with the text a press puts in (a call's
// brackets and commas, for its arguments).
const GROUPS = {
  inputs: 't progress length',
  music: 'beat bar bpm kick snare hat',
  logic: 'if and or not within > < >= <= == !=',
  waves: 'sin cos tan saw tri square pulse noise random',
  ease: 'easeIn easeOut easeInOut bounce elastic smoothstep',
  maths: 'abs min max floor ceil round fract mod pow sqrt exp log sign clamp mix step remap pi tau',
};
export const WORDS = (Object.entries(GROUPS) as [keyof typeof GROUPS, string][]).flatMap(([group, words]) => words.split(' ').map((word) => {
  const n = arity(word);
  return { group, word, insert: n ? `${word}(${', '.repeat(n - 1)})` : word };
}));
// The word list for a node with these variables: they come first among the inputs, and a built-in word one of them
// stands in for is left out.
export const wordsFor = (vars: readonly string[]) =>
  [...vars.map((word) => ({ group: 'inputs' as const, word, insert: word })), ...WORDS.filter((w) => !vars.includes(w.word))];
const BINARY: Record<string, (x: number, y: number) => number> = {
  '||': (x, y) => (x || y ? 1 : 0), '&&': (x, y) => (x && y ? 1 : 0),
  '==': (x, y) => (x === y ? 1 : 0), '!=': (x, y) => (x !== y ? 1 : 0),
  '<': (x, y) => (x < y ? 1 : 0), '>': (x, y) => (x > y ? 1 : 0), '<=': (x, y) => (x <= y ? 1 : 0), '>=': (x, y) => (x >= y ? 1 : 0),
  '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y, '%': (x, y) => x % y,
};
// loosest first; the word `not` binds between `&&` and the comparisons (the sign `!` binds tightly, with unary minus)
const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
const NOT_LEVEL = 2;
// the signs that set a name, after it: = sets, the others work the name's value with the sign before their =
const SETS = new Map([['=', ''], ['+=', '+'], ['-=', '-'], ['*=', '*'], ['/=', '/']]);
// A line break goes on with the statement after a sign that wants more (an operator, a comma, ?, :, a setting sign, a
// loop's in or ..), or before a two-sided operator other than - (a - may start a statement of its own) or a loop's {,
// so a formula written over several lines before scripts still reads as one, and a loop's head may wrap.
const GOES_ON_AFTER = new Set([...LEVELS.flat(), '!', 'not', ',', '?', ':', ...SETS.keys(), 'in', '..']);
const GOES_ON_BEFORE = new Set([...LEVELS.flat().filter((op) => op !== '-'), '?', ':', '{']);

export type Token = { text: string; kind: 'number' | 'name' | 'sign' | 'comment' | 'space' | 'bad'; start: number };
// One group per kind, in KINDS' order. A number stops before `..`, so 1..8 is 1, .., 8; a line break is a space of its
// own, as it ends a statement.
const TOKEN = /(\d+(?:\.(?!\.)\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([a-z_]\w*)|(\/\/[^\n]*)|(<=|>=|==|!=|&&|\|\||[-+*/]=|\.\.|[-+*/%!<>?:(),;{}=])|(\n|[^\S\n]+)/iy;
const KINDS = ['number', 'name', 'comment', 'sign', 'space'] as const;

// The code cut into tokens, every character in one, in order: for the parser, the formula box's colours and renaming.
// A character no token starts with is a bad token of its own.
export function tokens(code: string): Token[] {
  const out: Token[] = [];
  for (let start = 0; start < code.length;) {
    TOKEN.lastIndex = start;
    const m = TOKEN.exec(code);
    const text = m ? m[0] : String.fromCodePoint(code.codePointAt(start)!);   // a whole character, even past 65535
    out.push({ text, kind: m ? KINDS[m.findIndex((g, k) => k > 0 && g !== undefined) - 1] : 'bad', start });
    start += text.length;
  }
  return out;
}

// The names a script sets, which are its own: a name before a setting sign, or after `for`; only names validVar passes.
// Spaces, line breaks and comments between are passed over (where that makes a name its own wrongly, the script is
// refused anyway).
export function localsIn(toks: readonly Token[]): Set<string> {
  const words = toks.filter((t) => t.kind !== 'space' && t.kind !== 'comment');
  return new Set(words.filter((t, k) => t.kind === 'name' && validVar(t.text)
    && (SETS.has(words[k + 1]?.text ?? '') || words[k - 1]?.text === 'for')).map((t) => t.text));
}

// what a name is when it is none of the node's or the script's own: a built-in value (a variable or a constant), a
// word of the language (a function or a keyword), or neither; for the formula box's colours
export const nameKind = (name: string): 'value' | 'word' | undefined =>
  VARS.has(name) || CONSTS.has(name) ? 'value' : FUNCS.has(name) || KEYWORDS.has(name) ? 'word' : undefined;

// The code with every whole name `from` in it made `to`; a symbol the tokenizer cannot read is stepped over, so a
// formula still being typed is renamed too.
export function renameIn(code: string, from: string, to: string): string {
  return tokens(code).map((t) => (t.kind === 'name' && t.text === from ? to : t.text)).join('');
}

const MISSING = { ')': 'missing bracket', ':': 'missing colon', ',': 'missing comma' };

class Refused extends Error { line = 1; at = 0; }
const refuse = (why: string, line = 1, at = 0): never => { throw Object.assign(new Refused(why), { line, at }); };
const isName = (tok: string | undefined): tok is string => tok !== undefined && /^[a-z_]/i.test(tok);
// where a statement ends: a line break, a ;, the } of a loop's body, or the end
const isEnd = (tok: string | undefined): tok is '\n' | ';' | '}' | undefined => tok === undefined || tok === '\n' || tok === ';' || tok === '}';

function parse(code: string, own: ReadonlySet<string>, uses: Set<string>): Pick<Compiled & { ok: true }, 'run' | 'loops'> {
  // The tokens the parser reads: no spaces or comments; and/or as the signs they stand for; a line break (one for a run
  // of them) only where it ends a statement: outside round brackets, and not where the statement goes on (GOES_ON_AFTER
  // and GOES_ON_BEFORE, or a function's name before its bracket). Each with its line and where it starts, for an error.
  const all = tokens(code);
  const slots = new Map([...localsIn(all)].map((name, k) => [name, k]));
  const toks: string[] = [], lines: number[] = [], starts: number[] = [];
  const push = (tok: string, at: { line: number; start: number }) => { toks.push(tok); lines.push(at.line); starts.push(at.start); };
  let line = 1, depth = 0, gap: { line: number; start: number } | null = null;
  for (const t of all) {
    if (t.kind === 'bad') refuse('bad symbol', line, t.start);
    if (t.text === '\n') { if (depth === 0) gap ??= { line, start: t.start }; line++; continue; }
    if (t.kind === 'space' || t.kind === 'comment') continue;
    const tok = t.kind === 'name' ? WORD_OPS.get(t.text) ?? t.text : t.text, before = toks[toks.length - 1] ?? '';
    if (gap && !(GOES_ON_AFTER.has(before) || GOES_ON_BEFORE.has(tok) || (tok === '(' && arity(before) > 0))) push('\n', gap);
    gap = null;
    push(tok, { line, start: t.start });
    depth = Math.max(0, depth + (tok === '(' ? 1 : tok === ')' ? -1 : 0));
  }
  if (toks.every((t) => t === '\n' || t === ';')) refuse('empty');
  let i = 0, loops = false;
  // refused at the k-th token, the one just read unless said; past the last, at the end
  const fail = (why: string, k = i - 1): never => refuse(why, lines[k] ?? lines[lines.length - 1], starts[k] ?? code.length);
  // a bare = is out of place wherever something else was wanted
  const expect = (tok: ')' | ':' | ',') => { if (toks[i++] !== tok) fail(toks[i - 1] === '=' ? 'unexpected symbol' : MISSING[tok]); };

  // statements up to the end, or to the } closing a loop's body; the value of the last one run, 0 if none ran
  const block = (body: boolean): Fn => {
    const list: Fn[] = [];
    for (;;) {
      while (toks[i] === '\n' || toks[i] === ';') i++;
      if (i === toks.length) { if (body) fail('missing }', i); break; }
      if (toks[i] === '}') { i++; if (body) break; fail('unexpected symbol'); }
      list.push(statement());
      if (!isEnd(toks[i])) { i++; fail('unexpected symbol'); }
    }
    if (list.length === 1) return list[0];
    return (v) => { let x = 0; for (const s of list) x = s(v); return x; };
  };
  const statement = (): Fn => {
    const name = toks[i], how = SETS.get(toks[i + 1] ?? '');
    if (isName(name) && how !== undefined) {
      const slot = slots.get(name) ?? fail(`can't set ${name}`, i);
      i += 2;
      const value = ternary();
      if (!how) return (v) => (v.locals[slot] = value(v));
      const op = BINARY[how];
      return (v) => (v.locals[slot] = op(v.locals[slot], value(v)));
    }
    if (name !== 'for') return ternary();
    i++;
    const each = toks[i++];
    if (!isName(each)) return fail(isEnd(each) ? 'unfinished' : 'unexpected symbol');
    const slot = slots.get(each) ?? fail(`can't set ${each}`);
    if (toks[i++] !== 'in') fail('missing in');
    const lo = i, from = ternary(), loEnd = i;
    if (toks[i++] !== '..') fail('missing ..');
    const hi = i, to = ternary(), hiEnd = i;
    if (toks[i++] !== '{') fail('missing {');
    const first = i, body = block(true);
    loops = true;
    // a body run costs a step, and one more for each 32 of the body's tokens (line breaks and ; aside, a loop inside
    // counted), so a run's work stays bounded however long the body
    const cost = 1 + Math.floor(toks.slice(first, i - 1).filter((t) => t !== '\n' && t !== ';').length / 32);
    // bounds that are each one number: runs costing more than a run's steps are a mistake, said now (a name is NaN)
    const number = (k: number, end: number) => (end - k === 1 ? Number(toks[k]) : NaN);
    if ((Math.round(number(hi, hiEnd)) - Math.round(number(lo, loEnd)) + 1) * cost > MAX_STEPS) fail('loop too long', lo);
    return (v) => {
      let x = 0;
      for (let k = Math.round(from(v)), end = Math.round(to(v)); k <= end && v.budget.left > 0; k++) {
        v.budget.left -= cost;
        v.locals[slot] = k;
        x = body(v);
      }
      return x;
    };
  };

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
    if (isEnd(tok)) return fail('unfinished');
    if (tok === '(') { const f = ternary(); expect(')'); return f; }
    if (/^[\d.]/.test(tok)) { const n = Number(tok); return () => n; }
    if (!isName(tok)) return fail('unexpected symbol');
    // `not` after a sign is never a name; it is a button in the word list, so say how to use it there
    if (tok === 'not') return fail('put not in brackets');
    if (toks[i] === '(') {
      const fn = tok === 'if' ? null : FUNCS.get(tok) ?? fail('unknown name');
      i++;
      const args: Fn[] = [];
      while (i < toks.length && toks[i] !== ')') {
        if (args.length) expect(',');
        args.push(ternary());
      }
      expect(')');
      if (args.length !== arity(tok)) fail('wrong count');
      if (!fn) { const [cond, yes, no] = args; return (v) => (cond(v) ? yes(v) : no(v)); }
      return (v) => fn(...args.map((a) => a(v)));
    }
    const k = CONSTS.get(tok);
    if (k !== undefined) return () => k;
    const slot = slots.get(tok);
    if (slot !== undefined) return (v) => v.locals[slot];
    if (!VARS.has(tok) && !own.has(tok)) fail('unknown name');
    uses.add(tok);
    return (v) => (Object.hasOwn(v.vars, tok) ? v.vars[tok] : 0);
  };

  try {
    const f = block(false), n = slots.size;
    return { loops, run: (vars, budget = { left: MAX_STEPS }) => f({ vars, locals: new Array<number>(n).fill(0), budget }) };
  } catch (e) {
    // a stack overflow from a very deeply nested script is refused like any other, where it got to
    if (e instanceof RangeError) fail('too deep', i);
    throw e;
  }
}

// ponytail: the cache forgets everything past 500 formulas (typing makes one per keystroke); an LRU if that ever shows
const cache = new Map<string, Compiled>();

// vars: the node's variables, names the formula may read besides the built-in ones. run is handed one record of the
// values, the node's variables' put in after the built-ins', so a variable wins over a built-in of the same name.
export function compile(code: string, vars: readonly string[] = []): Compiled {
  const own = vars.filter(validVar);
  const key = `${own.join(' ')}\n${code}`;   // no valid name holds a space or a line break
  let c = cache.get(key);
  if (c) return c;
  try {
    if (code.length > MAX_CODE) refuse('too long');
    const uses = new Set<string>();
    c = { ok: true, ...parse(code, new Set(own), uses), uses };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    c = { ok: false, error: e.message, line: e.line, at: e.at };
  }
  if (cache.size >= 500) cache.clear();
  cache.set(key, c);
  return c;
}
