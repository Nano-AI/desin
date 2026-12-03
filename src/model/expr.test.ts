import { expect, test } from 'vitest';
import { compile, MAX_VARS, NAMES, validVar, WORDS, wordsFor } from './expr';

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
  for (const bad of ['', '1 +', '(1', 'window', 'constructor', 'a.b', 'alert(1)', 'sin(', 'x', '1 2', 'a = 1', '`x`', 'a'.repeat(2001)])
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
