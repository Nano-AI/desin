import { expect, test } from 'vitest';
import { compile, MAX_CODE, MAX_STEPS, MAX_VARS, NAMES, tokens, validVar, WORDS, wordsFor } from './expr';

// a node holding the variables a to d
const ABCD = ['a', 'b', 'c', 'd'];
const run = (code: string, vars = {}) => {
  const c = compile(code, ABCD);
  if (!c.ok) throw new Error(c.error);
  return c.run({ a: 0, b: 0, c: 0, d: 0, t: 0, beat: 0, bar: 0, progress: 0, length: 10, bpm: 120, kick: 0, snare: 0, hat: 0, ...vars });
};

test('arithmetic, precedence and functions', () => {
  expect(run('1 + 2 * 3')).toBe(7); expect(run('(1 + 2) * 3')).toBe(9); expect(run('-a + 4', { a: 1 })).toBe(3);
  expect(run('7 % 4')).toBe(3); expect(run('2 < 3')).toBe(1); expect(run('2 >= 3 || 1 == 1')).toBe(1); expect(run('!1')).toBe(0);
  expect(run('t > 2 ? 10 : 20', { t: 3 })).toBe(10); expect(run('1 ? 2 ? 3 : 4 : 5')).toBe(3);
  expect(run('max(1, min(5, 3))')).toBe(3); expect(run('clamp(9, 0, 1)')).toBe(1); expect(run('mix(0, 10, 0.5)')).toBe(5);
  expect(run('sin(0) + cos(0)')).toBeCloseTo(1); expect(run('floor(2.7) + fract(2.75)')).toBeCloseTo(2.75);
  expect(run('pi')).toBeCloseTo(Math.PI); expect(run('random(3)')).toBe(run('random(3)'));
});
test('the rest of the language', () => {
  expect(run('10 - 4 - 3')).toBe(3); expect(run('8 / 2 / 2')).toBe(2); expect(run('2 * -3')).toBe(-6);
  expect(run('1 != 2')).toBe(1); expect(run('1 && 0')).toBe(0); expect(run('0 || 0')).toBe(0); expect(run('!0')).toBe(1);
  expect(run('3 <= 3')).toBe(1); expect(run('2 > 3')).toBe(0); expect(run('.5 + 1.5 + 1e2')).toBe(102);
  expect(run('abs(-2) + pow(2, 3) + sqrt(9)')).toBe(13); expect(run('mod(-1, 3)')).toBe(2);
  expect(run('step(0.5, 0.4)')).toBe(0); expect(run('step(0.5, 0.5)')).toBe(1); expect(run('smoothstep(0, 1, 0.5)')).toBe(0.5);
  expect(run('beat + progress + bpm + kick + snare + hat + b + c + d', { beat: 1, progress: 2, kick: 3, snare: 4, hat: 5, b: 6, c: 7, d: 8 })).toBe(156);
  const r = run('random(2)');
  expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(1); expect(run('random(2.9)')).toBe(r); expect(run('random(3)')).not.toBe(r);
});
test('everything else is refused, with a message', () => {
  // '1 = 1' stands where 'a = 1' stood: a script may set a (Task 6), a number may not be set
  for (const bad of ['', '1 +', '(1', 'window', 'constructor', 'a.b', 'alert(1)', 'sin(', 'x', '1 2', '1 = 1', '`x`', 'a'.repeat(2001)])
    expect(compile(bad), bad).toMatchObject({ ok: false, error: expect.any(String) });
  expect(compile('a + 1', ABCD)).toBe(compile('a + 1', ABCD));   // cached
});
test('names from the language underneath are refused, with one or two lowercase words', () => {
  for (const bad of ['__proto__', 'toString', 'toString()', 'constructor(1)', 'hasOwnProperty(1)', 'valueOf', 'this', 'Math', 'sin.constructor', 'sin(1, 2)', 'min(1)', '   ', '1 ? 2', 'a[0]', '"a"', 'a;b'])
    expect(compile(bad), bad).toMatchObject({ ok: false, error: expect.stringMatching(/^[a-z]+( [a-z]+)?$/) });
});
test('a formula knows which names it reads', () => {
  const c = compile('a * 2 + sin(t)', ABCD);
  expect(c.ok && [...c.uses].sort()).toEqual(['a', 't']);
  const none = compile('sin(3) * pi');
  expect(none.ok && none.uses.size).toBe(0);
});
test('a deep formula is refused or run, never a crash', () => {
  const deep = '('.repeat(999) + '1' + ')'.repeat(999);
  expect(() => compile(deep)).not.toThrow();
  const neg = '-'.repeat(1999) + '1';
  const c = compile(neg);
  expect(c.ok && c.run({})).toBe(-1);
});

test('if picks a branch and runs only that one', () => {
  expect(run('if(1, 2, 3)')).toBe(2); expect(run('if(0, 2, 3)')).toBe(3);
  expect(run('if(t > 1, a, b)', { t: 2, a: 7, b: 8 })).toBe(7);
  for (const bad of ['if(1, 2)', 'if(1, 2, 3, 4)', 'if()']) expect(compile(bad), bad).toMatchObject({ ok: false, error: 'wrong count' });
  // the inputs count their reads: the branch not taken is never read
  for (const [cond, want] of [[0, { a: 0, b: 1 }], [1, { a: 1, b: 0 }]] as const) {
    const reads = { a: 0, b: 0 };
    const vars = { get a() { reads.a++; return 7; }, get b() { reads.b++; return 8; } };
    const c = compile(`if(${cond}, a, b)`, ABCD);
    expect(c.ok && c.run(vars)).toBe(cond ? 7 : 8);
    expect(reads, `if(${cond}, a, b)`).toEqual(want);
  }
});
test('and, or and not are the signs in words, never names', () => {
  expect(run('1 and 0')).toBe(0); expect(run('1 or 0')).toBe(1); expect(run('not 0')).toBe(1);
  expect(run('1 and 1')).toBe(1); expect(run('not 1 or 0')).toBe(run('!1 || 0'));
  for (const bad of ['and', 'or', 'not', 'and + 1', 'and(1)', 'not(1, 2)', '1 and', 'if', 'if(1, not, 2)', 'not + 1', 'a not b'])
    expect(compile(bad), bad).toMatchObject({ ok: false, error: expect.any(String) });
});
test('the word not binds looser than a comparison and tighter than and; the sign ! stays tight', () => {
  expect(run('not kick > 0.5', { kick: 0.3 })).toBe(1);   // not (kick > 0.5)
  expect(run('!kick > 0.5', { kick: 0.3 })).toBe(0);      // (!kick) > 0.5
  expect(run('not a and b', { a: 0, b: 0 })).toBe(0);     // (not a) and b
  expect(run('not a or b', { a: 1, b: 1 })).toBe(1);      // (not a) or b
  expect(run('not a == b', { a: 1, b: 2 })).toBe(1);      // not (a == b)
  expect(run('not not 0')).toBe(0); expect(run('not not 3')).toBe(1);
  const c = compile('not a and not b', ABCD);
  expect(c.ok && [...c.uses].sort()).toEqual(['a', 'b']);
});
test('a not after a sign says to put it in brackets', () => {
  for (const bad of ['a + not b', '-not a', 'a == not b', '!not 1', 'a * not(1)'])
    expect(compile(bad, ABCD), bad).toMatchObject({ ok: false, error: 'put not in brackets' });
  expect(run('a + (not b)', { a: 2, b: 0 })).toBe(3);
  for (const name of ['not1', 'NOT', 'nothing']) expect(compile(name), name).toMatchObject({ ok: false, error: 'unknown name' });
  // a not out of place anywhere else keeps its own message
  expect([compile('not'), compile('not)'), compile('a not b', ABCD), compile('not(1, 2)')].map((c) => !c.ok && c.error))
    .toEqual(['unfinished', 'unexpected symbol', 'unexpected symbol', 'missing bracket']);
});
test('maths, waves and noise', () => {
  expect(run('remap(5, 0, 10, 0, 1)')).toBe(0.5); expect(run('remap(5, 2, 2, 7, 9)')).toBe(7); expect(run('remap(20, 0, 10, 0, 1)')).toBe(2);
  expect(run('tan(0) + round(2.5) + ceil(0.2) + sign(-3) + exp(0)')).toBe(0 + 3 + 1 - 1 + 1);
  expect(run('log(0)')).toBe(0); expect(run('log(-1)')).toBe(0); expect(run('log(exp(2))')).toBeCloseTo(2);
  expect(run('saw(0.25)')).toBe(0.25); expect(run('saw(1.25)')).toBe(0.25);
  expect(run('tri(0.5)')).toBe(1); expect(run('tri(1)')).toBe(0); expect(run('tri(0.25)')).toBe(0.5);
  expect(run('square(0.25)')).toBe(1); expect(run('square(0.75)')).toBe(0);
  expect(run('pulse(0.1, 0.2)')).toBe(1); expect(run('pulse(0.3, 0.2)')).toBe(0);
  expect(run('noise(3)')).toBe(run('random(3)'));
  const n = run('noise(3.5)');
  expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(1);
  expect(Math.abs(n - (run('random(3)') + run('random(4)')) / 2)).toBeLessThan(0.5);
  expect(Math.abs(run('noise(3.999)') - run('noise(4)'))).toBeLessThan(0.01);   // smooth across a whole number
  expect(run('tau')).toBe(2 * run('pi'));
});
test('every ease goes from 0 at 0 to 1 at 1', () => {
  for (const f of ['easeIn', 'easeOut', 'easeInOut', 'bounce', 'elastic']) {
    expect(run(`${f}(0)`), f).toBeCloseTo(0, 10); expect(run(`${f}(1)`), f).toBeCloseTo(1, 10);
    expect(run(`${f}(-5)`), f).toBeCloseTo(0, 10); expect(run(`${f}(5)`), f).toBeCloseTo(1, 10);   // x is held to 0..1
  }
  expect(run('easeInOut(0.5)')).toBe(0.5); expect(run('easeIn(0.5)')).toBe(0.125); expect(run('easeOut(0.5)')).toBe(0.875);
});
test('within(x, from, to) is 1 from `from` up to just before `to`, otherwise 0', () => {
  expect([1.99, 2, 5.99, 6].map((bar) => run('within(bar, 2, 6)', { bar }))).toEqual([0, 1, 1, 0]);
  for (const bad of ['within(1, 2)', 'within(1, 2, 3, 4)', 'within()']) expect(compile(bad), bad).toMatchObject({ ok: false, error: 'wrong count' });
  expect(WORDS.find((w) => w.word === 'within')).toEqual({ group: 'logic', word: 'within', insert: 'within(, , )' });
});
test('five arguments are counted like any other', () => {
  expect(compile('remap(1, 2)')).toMatchObject({ ok: false, error: 'wrong count' });
  expect(compile('remap(1, 2, 3, 4, 5, 6)')).toMatchObject({ ok: false, error: 'wrong count' });
  expect(compile('sin()')).toMatchObject({ ok: false, error: 'wrong count' });
});
test('bar and length are read like t, and no word of the language is taken for an input', () => {
  expect(run('bar * 4 + length', { bar: 2, length: 30 })).toBe(38);
  const c = compile('a and not b or if(c, bar, length) + tau', ABCD);
  expect(c.ok && [...c.uses].sort()).toEqual(['a', 'b', 'bar', 'c', 'length']);
});
test('the word list holds every name the language knows, and each word works', () => {
  const words = WORDS.map((w) => w.word);
  for (const name of NAMES) expect(words, name).toContain(name);
  expect(new Set(words).size).toBe(words.length);
  for (const s of ['>', '<', '>=', '<=', '==', '!=']) expect(WORDS.find((w) => w.word === s)?.group, s).toBe('logic');
  const at = (group: string) => WORDS.filter((w) => w.group === group).map((w) => w.word);
  expect(at('inputs')).toEqual(['t', 'progress', 'length']);
  expect(at('music')).toEqual(['beat', 'bar', 'bpm', 'kick', 'snare', 'hat']);
  expect(at('logic').slice(0, 4)).toEqual(['if', 'and', 'or', 'not']);
  expect(at('waves')).toEqual(['sin', 'cos', 'tan', 'saw', 'tri', 'square', 'pulse', 'noise', 'random']);
  expect(at('ease')).toEqual(['easeIn', 'easeOut', 'easeInOut', 'bounce', 'elastic', 'smoothstep']);
  expect(at('maths')).toContain('pi'); expect(at('maths')).toContain('tau'); expect(at('maths')).toContain('remap');
  const insert = (word: string) => WORDS.find((w) => w.word === word)?.insert;
  expect([insert('if'), insert('sin'), insert('kick'), insert('and'), insert('remap')]).toEqual(['if(, , )', 'sin()', 'kick', 'and', 'remap(, , , , )']);
  for (const { word, insert } of WORDS) {
    const filled = insert.replace(/(?<=\(|, )(?=,|\))/g, '0');   // a 0 in every empty argument
    expect([filled, `0 ${insert} 0`, `${insert} 0`].some((s) => compile(s).ok), word).toBe(true);
  }
});
test('hostile input is still refused', () => {
  for (const bad of ['constructor', '__proto__', 'a.b', 'a[0]', 'if', 'if(', 'if.constructor', 'tau(1)', 'pi.x', 'length.x', 'noise.call'])
    expect(compile(bad), bad).toMatchObject({ ok: false, error: expect.stringMatching(/^[a-z]+( [a-z]+)?$/) });
  // a name handed in as a variable is one only if it is a valid one
  for (const [bad, vars] of [['__proto__', ['__proto__']], ['sin', ['sin']], ['Kick', ['Kick']], ['x.y', ['x']], ['toString', ['toString']]] as [string, string[]][])
    expect(compile(bad, vars), bad).toMatchObject({ ok: false, error: expect.stringMatching(/^[a-z]+( [a-z]+)?$/) });
});

test('a variable is a lowercase word of up to 12 letters, digits and _, and no word of the language', () => {
  expect(MAX_VARS).toBe(8);
  for (const name of ['kick', 'x1', 'my_var', 'constructor', 'tostring', 'valueof', 't', 'a', 'abcdefghijkl']) expect(validVar(name), name).toBe(true);
  for (const name of ['Kick', '1x', '_x', 'sin', 'pi', 'tau', 'if', 'and', 'or', 'not', 'for', 'in', '__proto__', 'constructor1234', 'abcdefghijklm', '', 'a b', 'a-b'])
    expect(validVar(name), name).toBe(false);
});
test('a node\'s variables are names its formula may read, a to d among them only when they are its variables', () => {
  expect(compile('q', [])).toMatchObject({ ok: false, error: 'unknown name' });
  expect(compile('q')).toMatchObject({ ok: false, error: 'unknown name' });
  const q = compile('q', ['q']);   // after the one without, so a cache that forgot the variables would hand that back
  expect(q.ok && q.run({ q: 3 })).toBe(3);
  expect(q.ok && [...q.uses]).toEqual(['q']);
  expect(compile('q', ['q'])).toBe(q);
  const kick = compile('kick * 2', ['kick']);
  expect(kick.ok && kick.run({ kick: 0.25 })).toBe(0.5);
  for (const letter of ABCD) expect(compile(`${letter} + 1`), letter).toMatchObject({ ok: false, error: 'unknown name' });
});
test('constructor, tostring and valueof are plain variables, read only from the values handed in', () => {
  for (const name of ['constructor', 'tostring', 'valueof']) {
    expect(compile(name), name).toMatchObject({ ok: false, error: 'unknown name' });
    const c = compile(`${name} + 1`, [name]);
    expect(c.ok && c.run(Object.assign(Object.create(null), { [name]: 2 })), name).toBe(3);
    expect(c.ok && c.run({}), name).toBe(1);   // one not handed in is 0, never something inherited from Object
  }
});
test('the word list lists a node\'s variables first among the inputs, and drops the built-in words they stand in for', () => {
  const at = (vars: string[], group: string) => wordsFor(vars).filter((w) => w.group === group).map((w) => w.word);
  expect(at([], 'inputs')).toEqual(['t', 'progress', 'length']);
  expect(at(['kick', 'speed', 't'], 'inputs')).toEqual(['kick', 'speed', 't', 'progress', 'length']);
  expect(at(['kick'], 'music')).toEqual(['beat', 'bar', 'bpm', 'snare', 'hat']);
  expect(wordsFor(['speed']).find((w) => w.word === 'speed')).toEqual({ group: 'inputs', word: 'speed', insert: 'speed' });
  expect(wordsFor([]).map((w) => w.word)).toEqual(WORDS.map((w) => w.word));
});

test('a script: lines, names it sets, sums and loops; the last value is the result', () => {
  expect(run('x = 2\nx * 3')).toBe(6);
  expect(run('x = 1; x += 2; x')).toBe(3);
  expect(run('x = 8; x -= 2; x *= 3; x /= 4')).toBe(4.5);   // the value just set
  expect(run('n += 1\nn')).toBe(1);                         // a name starts at 0
  expect(run('total = 0\nfor i in 1..4 { total += i }\ntotal')).toBe(10);
  expect(run('for i in 1..3 { for j in 1..3 { n += 1 } }\nn')).toBe(9);
  expect(run('for i in 3..1 { n += 1 }\nn')).toBe(0);      // never backwards
  expect(run('for i in 1..4 { x = i * 2 }')).toBe(8);      // a loop last: its body's last value
  expect(run('for i in 3..1 { x = 5 }')).toBe(0);           // or 0 if it never ran
  expect(run('for i in 0.6..2.4 { n += i }\nn')).toBe(3);   // the bounds rounded
  expect(run('for i in 1..3 { }\ni')).toBe(3);              // the loop's name keeps its last value
  expect(run('for i in 1..4 {\n  n += i\n}\nn')).toBe(10);
  expect(run('for i in 1..2 { a += 1; b += 2 }\na + b')).toBe(6);
  expect(run('// start\n\nx = 2 // two\n\n// end\nx + 1\n')).toBe(3);
  expect(run('x = 4\n')).toBe(4);
  // a bracket may wrap over lines; the ternary and if work inside statements; == compares
  expect(run('x = (1 +\n  2)\nx * 2')).toBe(6);
  expect(run('x = kick > 0.5 ? 1 : 2\ny = if(x == 1, 10, 20)\ny', { kick: 0.9 })).toBe(10);
  expect(compile('// only a comment\n\n')).toMatchObject({ ok: false, error: 'empty' });
});
test('a script\'s error says its line', () => {
  expect(compile('x = ')).toMatchObject({ ok: false, error: 'unfinished', line: 1 });
  expect(compile('x = 1\ny = 2\nz = sin(')).toMatchObject({ ok: false, error: 'missing bracket', line: 3 });
  expect(compile('x = 1\n\nq')).toMatchObject({ ok: false, error: 'unknown name', line: 3 });
  expect(compile('x = 1 +\ny')).toMatchObject({ ok: false, error: 'unknown name', line: 2 });   // one statement over two lines
  expect(compile('sin(t)')).not.toHaveProperty('line');
  expect(compile('sin = 2')).toMatchObject({ ok: false, error: "can't set sin", line: 1 });
  for (const name of ['pi', 'if', 'not', 'for', 'in', 'cos'])
    expect(compile(`x = 1\n${name} = 2`), name).toMatchObject({ ok: false, error: `can't set ${name}`, line: 2 });
  expect(compile('n = 0\nfor i 1..2 { n += 1 }')).toMatchObject({ ok: false, error: 'missing in', line: 2 });
  expect(compile('for i in 1 2 { }')).toMatchObject({ ok: false, error: 'missing ..' });
  expect(compile('for i in 1..2 n += 1')).toMatchObject({ ok: false, error: 'missing {' });
  expect(compile('for i in 1..2 {\n  n += 1\n')).toMatchObject({ ok: false, error: 'missing }', line: 2 });
  expect(compile('for sin in 1..2 { }')).toMatchObject({ ok: false, error: "can't set sin" });
  // = sets only as a statement's second word
  for (const bad of ['1 = 1', '(x = 1)', 'x = y = 1', 'x = = 1', '}'])
    expect(compile(bad), bad).toMatchObject({ ok: false, error: 'unexpected symbol', line: 1 });
});
test('a name a script sets is its own: read before outside names, and not among those it uses', () => {
  for (const vars of [[], ['kick']]) {
    const c = compile('kick = 5\nkick', vars);
    expect(c.ok && c.run({ kick: 0.9 }), vars.join()).toBe(5);
    expect(c.ok && c.uses.size, vars.join()).toBe(0);
  }
  const c = compile('y = a + 1\ny * t', ['a']);
  expect(c.ok && [...c.uses].sort()).toEqual(['a', 't']);
  expect(c.ok && c.run({ a: 2, t: 3 })).toBe(9);
});
test('loops share one budget of MAX_STEPS body runs a run; a long one with number bounds is refused', () => {
  expect(MAX_STEPS).toBe(4096);
  expect(compile('for i in 1..100000 { n += 1 }')).toMatchObject({ ok: false, error: 'loop too long', line: 1 });
  expect(compile('for i in 1..4097 { n += 1 }')).toMatchObject({ ok: false, error: 'loop too long' });
  expect(run('for i in 1..4096 { n += 1 }\nn')).toBe(4096);
  const at = performance.now();
  expect(run('m = 100000\nfor i in 1..m { n += 1 }\nn')).toBe(4096);
  expect(performance.now() - at).toBeLessThan(2500);   // a backstop against unbounded work only; the count above is the check
  expect(run('m = 1000\nfor i in 1..m { o += 1\n  for j in 1..m { n += 1 } }\nn + o')).toBe(4096);
  expect(run('for i in a..5 { n += 1 }\nn', { a: -Infinity })).toBe(4096);
  expect(run('for i in 0..a { n += 1 }\nn', { a: NaN })).toBe(0);
  // each run has its own budget and names, even a run inside another's
  const inner = compile('m = 100000\nfor i in 1..m { n += 1 }\nn');
  const outer = compile('for i in 1..2 { s += a }\ns', ['a']);
  expect(inner.ok && outer.ok && outer.run({ get a() { return inner.run({}); } })).toBe(8192);
});
test('hostile scripts are refused or run as plain numbers, never a crash or a hang', () => {
  for (const name of ['__proto__', 'toString', 'Kick'])
    expect(compile(`${name} = 1\n${name}`), name).toMatchObject({ ok: false, error: `can't set ${name}`, line: 1 });
  expect(compile('for __proto__ in 1..2 { }')).toMatchObject({ ok: false });
  const c = compile('constructor = 2\nconstructor += 1\nconstructor');
  expect(c.ok && c.run({})).toBe(3);
  for (const bad of ['{'.repeat(2000), 'for i in 1..2 {'.repeat(134).slice(0, 2000), 'for i in 1..2 {'.repeat(133)]) {
    expect(() => compile(bad)).not.toThrow();
    expect(compile(bad)).toMatchObject({ ok: false, error: expect.any(String), line: expect.any(Number) });
  }
  // Random strings of tokens and whole statements: each compiles or is refused, and runs. Enough of them compile, and
  // enough run a loop, that this stays a check of the parser and the loops; the time is a backstop against a hang only.
  const TOKENS = ['1', '0', '8', '100000', '.5', 'x', 'n', 'i', 'a', 'kick', 't', 'sin', 'min', 'if', 'not', 'and', 'for', 'in', 'pi',
    '__proto__', 'constructor', 'toString', '+', '-', '*', '/', '%', '!', '<', '==', '?', ':', '(', ')', ',', '=', '+=', '*=', '..',
    '{', '}', '// c'];
  const STATEMENTS = ['n += 1', 'x = 100000', 'x = sin(t) * kick', 'n += i * a', 'x + n', 'for i in 1..x {', 'for j in a..100000 {', '}',
    'for i in 1..x { n += 1 }', 'for j in a..100000 { x += sin(j) * kick }', 'for k in 0..n { for j in 1..3 { n += j } }'];
  const SEPS = [' ', '\n', '\n', '; '];
  let seed = 7, slowest = 0, compiled = 0, looped = 0;
  const next = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const piece = () => (next(2) ? TOKENS[next(TOKENS.length)] : STATEMENTS[next(STATEMENTS.length)]);
  for (let k = 0; k < 20000; k++) {
    let code = piece();
    for (let j = k % 8; j > 0; j--) code += SEPS[next(SEPS.length)] + piece();
    const at = performance.now();
    const r = compile(code, ['a', 'kick']);
    if (r.ok) {
      const budget = { left: MAX_STEPS };
      r.run({ a: 1, kick: 0.5, t: 2 }, budget);
      compiled++;
      if (budget.left < MAX_STEPS) looped++;
    } else if (!(r.line >= 1 && typeof r.error === 'string')) throw new Error(code);
    slowest = Math.max(slowest, performance.now() - at);
  }
  expect(slowest).toBeLessThan(2500);
  expect(compiled).toBeGreaterThan(1000);
  expect(looped).toBeGreaterThan(300);
});
test('tokens: every character of the code in one token, in order', () => {
  const code = 'x = 1.5 // set\n\n   y\t+= x # 2..8 {}\n';
  const t = tokens(code);
  expect(t.map((k) => k.text).join('')).toBe(code);
  expect(t.every((k, j) => k.start === (j ? t[j - 1].start + t[j - 1].text.length : 0))).toBe(true);
  expect(t.filter((k) => k.kind !== 'space').map((k) => `${k.kind} ${k.text}`)).toEqual([
    'name x', 'sign =', 'number 1.5', 'comment // set', 'name y', 'sign +=', 'name x', 'bad #', 'number 2', 'sign ..', 'number 8', 'sign {', 'sign }',
  ]);
  expect(tokens('a\n\nb').map((k) => k.text)).toEqual(['a', '\n', '\n', 'b']);   // a line break is a token of its own
  expect(tokens('')).toEqual([]);
});

test('a long loop body costs more steps a run, so a run stays quick however long the body', () => {
  const fat = `m = 100000\nfor i in 1..m { x = 1${' + sin(x)'.repeat(200)} }\ni`;
  expect(fat.length).toBeLessThanOrEqual(MAX_CODE);
  const c = compile(fat);
  if (!c.ok) throw new Error(c.error);
  // the times are backstops against unbounded work only; the run counts are the check
  let at = performance.now();
  expect(c.run({})).toBe(128);   // 1003 tokens in the body: 1 + 31 steps a run
  expect(performance.now() - at).toBeLessThan(2500);
  at = performance.now();
  let runs = 0;
  for (let k = 0; k < 241; k++) runs += c.run({});   // the plot's samples, each stopped by its own budget
  expect(performance.now() - at).toBeLessThan(100000);
  expect(runs).toBe(241 * 128);
  // nested long bodies share the one budget: 33 tokens inside, 44 around it (the inner loop counted), 2 steps a run each
  const plus = ' + 0'.repeat(15);
  expect(run(`m = 100\nfor i in 1..m { o += 1\n  for j in 1..m { n += 1${plus} } }\n2 * (n + o)`)).toBe(MAX_STEPS);
});
test('a line break goes on with the statement after a sign that wants more, or before a two-sided operator but -', () => {
  expect(run('sin(t) *\n2', { t: 1 })).toBe(Math.sin(1) * 2);
  expect(run('sin(t)\n* 2', { t: 1 })).toBe(Math.sin(1) * 2);
  expect(run('a >\n0.5 ? 1\n: 0', { a: 0.7 })).toBe(1);
  expect(run('max(1,\n2)')).toBe(2);
  expect(run('x = 1\n-x')).toBe(-1);              // a - starts a statement of its own
  expect(run('x =\n  2\nx * 3')).toBe(6);
  expect(run('kick > 0.5\n  and t > 1', { kick: 1, t: 2 })).toBe(1);
  expect(run('sin\n(t)', { t: 1 })).toBe(Math.sin(1));   // a function's name and its bracket
  expect(run('x = 2\n(x + 1) * 3')).toBe(9);       // a bracket after a value starts a statement
  expect(run('x = 1 +\n\n// a note\n  2\nx')).toBe(3);   // blank lines and comments between
  // a loop's head over lines: a line may start with its {, and end with its in or ..
  expect(run('for i in 1..3\n{ n += i }\nn')).toBe(6);
  expect(run('for i in 1..\n3 { n += i }\nn')).toBe(6);
  expect(run('for i in\n1..3 { n += i }\nn')).toBe(6);
  // an error's line is the bad token's own, whichever line of its statement that is
  expect(compile('x = sin(t) *\n  q')).toMatchObject({ ok: false, error: 'unknown name', line: 2 });
  expect(compile('y = 1 +\n2 +\nfoo')).toMatchObject({ ok: false, error: 'unknown name', line: 3 });
  expect(compile('kick > 0.5\n? 1\n: q')).toMatchObject({ ok: false, error: 'unknown name', line: 3 });
  expect(compile('max(1,\n q)')).toMatchObject({ ok: false, error: 'unknown name', line: 2 });
  expect(compile('x = 1 +\n\n// a note\n')).toMatchObject({ ok: false, error: 'unfinished', line: 1 });
});
// single-expression formulas, from the tests above
const FORMULAS = [
  '1 + 2 * 3', '(1 + 2) * 3', '-a + 4', '7 % 4', '2 < 3', '2 >= 3 || 1 == 1', '!1', 't > 2 ? 10 : 20', '1 ? 2 ? 3 : 4 : 5',
  'max(1, min(5, 3))', 'clamp(9, 0, 1)', 'mix(0, 10, 0.5)', 'sin(0) + cos(0)', 'floor(2.7) + fract(2.75)', '10 - 4 - 3', '8 / 2 / 2',
  '2 * -3', '1 != 2', '1 && 0', '0 || 0', '3 <= 3', '.5 + 1.5 + 1e2', 'abs(-2) + pow(2, 3) + sqrt(9)', 'mod(-1, 3)', 'step(0.5, 0.4)',
  'smoothstep(0, 1, 0.5)', 'beat + progress + bpm + kick + snare + hat + b + c + d', 'if(t > 1, a, b)', '1 and 0', 'not 1 or 0',
  'not kick > 0.5', '!kick > 0.5', 'not a and b', 'not a == b', 'not not 3', 'a + (not b)', 'remap(5, 0, 10, 0, 1)', 'bar * 4 + length',
  'a and not b or if(c, bar, length) + tau', 'pulse(0.1, 0.2) + random(2.9)', 'a * 2 + sin(t)', 'kick * 2',
];
test('a formula that read as one before still does, with a line break in any place but before a two-sided minus', () => {
  const sets = [
    { a: 1, b: 0, c: 2, d: 3, t: 3, kick: 0.3, beat: 1, bar: 2, length: 30, progress: 0.5, snare: 0.2, hat: 0.1, bpm: 120 },
    { a: 0, b: 1, c: 0, d: -2, t: 0.5, kick: 0.9, beat: 7, bar: 0.25, length: 10, progress: 0.1, snare: 0, hat: 1, bpm: 90 },
  ];
  const valueEnd = (t: { kind: string; text: string }) => t.kind === 'number' || t.text === ')' || (t.kind === 'name' && !['not', 'and', 'or'].includes(t.text));
  expect(FORMULAS.length).toBeGreaterThanOrEqual(30);
  for (const f of FORMULAS) {
    const toks = tokens(f).filter((t) => t.kind !== 'space');
    for (const [k, t] of toks.entries()) {
      if (k === 0 || (t.text === '-' && valueEnd(toks[k - 1]))) continue;
      const broken = `${f.slice(0, t.start)}\n${f.slice(t.start)}`;
      for (const vars of sets) expect(run(broken, vars), JSON.stringify(broken)).toBe(run(f, vars));
    }
  }
});

test('a run may be handed a budget: its loops spend from it and stop when it runs out', () => {
  const c = compile('m = 100000\nfor i in 1..m { n += 1 }\nn');
  if (!c.ok) throw new Error(c.error);
  expect(c.loops).toBe(true);
  const ten = { left: 10 };
  expect(c.run({}, ten)).toBe(10);
  expect(ten.left).toBe(0);
  const five = compile('for i in 1..5 { n += 1 }\nn'), budget = { left: 100 };
  expect(five.ok && five.run({}, budget)).toBe(5);
  expect(budget.left).toBe(95);
  expect(c.run({})).toBe(MAX_STEPS);   // with none handed in, a run has MAX_STEPS of its own
  expect(compile('sin(t)')).toMatchObject({ ok: true, loops: false });
  expect(compile('x = 1\nfor i in 1..2 { }')).toMatchObject({ ok: true, loops: true });
});
test('a loop with number bounds is too long when its runs cost more steps than a run has', () => {
  const plus = ' + 0'.repeat(15);   // n += 1 + 0 ...: 33 tokens, 2 steps a run
  expect(compile(`for i in 1..3000 { n += 1${plus} }`)).toMatchObject({ ok: false, error: 'loop too long', line: 1 });
  expect(run(`for i in 1..2048 { n += 1${plus} }\nn`)).toBe(2048);
});
test('a character past the first 65536 is one token, whole', () => {
  const t = tokens('x 🎵');
  expect(t.map((k) => [k.kind, k.text])).toEqual([['name', 'x'], ['space', ' '], ['bad', '🎵']]);
  expect(t.map((k) => k.text).join('')).toBe('x 🎵');
  expect(compile('x 🎵')).toMatchObject({ ok: false, error: 'bad symbol', line: 1, at: 2 });
});
