import { expect, test } from 'vitest';
import { compile } from './expr';

const run = (code: string, vars = {}) => {
  const c = compile(code);
  if (!c.ok) throw new Error(c.error);
  return c.run({ a: 0, b: 0, c: 0, d: 0, t: 0, beat: 0, progress: 0, bpm: 120, kick: 0, snare: 0, hat: 0, ...vars });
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
  expect(compile('a + 1')).toBe(compile('a + 1'));   // cached
});
test('names from the language underneath are refused, with one or two lowercase words', () => {
  for (const bad of ['__proto__', 'toString', 'toString()', 'constructor(1)', 'hasOwnProperty(1)', 'valueOf', 'this', 'Math', 'sin.constructor', 'sin(1, 2)', 'min(1)', '   ', '1 ? 2', 'a[0]', '"a"', 'a;b'])
    expect(compile(bad), bad).toMatchObject({ ok: false, error: expect.stringMatching(/^[a-z]+( [a-z]+)?$/) });
});
test('a formula knows which names it reads', () => {
  const c = compile('a * 2 + sin(t)');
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
