import { expect, test } from 'vitest';
import type { Item } from './library';
import { crossing, pickOther, startAt } from './shuffle';

const item = (id: string, kind: Item['kind'] = 'video', demo = false): Item =>
  ({ id, name: id, kind, size: 1, added: 0, seconds: 10, thumb: null, ...(demo ? { demo: true } : {}) });
// how often each item is picked as r runs evenly over [0, 1)
function counts(items: Item[], showing: string | null, n = 300, set: string | null = null): Record<string, number> {
  const seen: Record<string, number> = {};
  for (let k = 0; k < n; k++) {
    const id = pickOther(items, showing, k / n, set)!.id;
    seen[id] = (seen[id] ?? 0) + 1;
  }
  return seen;
}

test('shuffle picks a video other than the one showing, each as likely; never a picture, a song or the demo', () => {
  const items = [item('demo:video', 'video', true), item('demo:song', 'song', true), item('a'), item('b'), item('c'), item('p', 'picture'), item('s', 'song')];
  expect(counts(items, 'b')).toEqual({ a: 150, c: 150 });
  expect(counts(items, null)).toEqual({ a: 100, b: 100, c: 100 });
  expect(counts(items, 'p')).toEqual({ a: 100, b: 100, c: 100 });   // a picture showing: every video is another
  expect(pickOther(items, 'b', 1)?.id).toBe('c');                     // r at its very top still picks one
  expect(pickOther([item('a'), item('b')], 'a', 0.99)?.id).toBe('b'); // one other: always it
  // none to change to: an empty library, only the one showing, only the demo clip, only pictures and songs
  expect(pickOther([], null, 0.5)).toBeNull();
  expect(pickOther([item('a')], 'a', 0.5)).toBeNull();
  expect(pickOther([item('demo:video', 'video', true), item('a')], 'a', 0.5)).toBeNull();
  expect(pickOther([item('p', 'picture'), item('s', 'song')], null, 0.5)).toBeNull();
});

test('within a set, shuffle picks another of its videos, each as likely; a set of one keeps to it; a set gone, every video', () => {
  const v = (id: string, set?: string): Item => ({ ...item(id), ...(set ? { set } : {}) });
  const items = [v('a'), v('h1', 'house'), v('h2', 'house'), v('h3', 'house'), v('y1', 'hyperpop'), { ...item('hp', 'picture'), set: 'house' }];
  expect(counts(items, 'h1', 300, 'house')).toEqual({ h2: 150, h3: 150 });   // never the one showing, nor the set's picture
  expect(counts(items, 'a', 300, 'house')).toEqual({ h1: 100, h2: 100, h3: 100 });
  expect(pickOther(items, 'a', 0.5, 'hyperpop')?.id).toBe('y1');             // a set of one: its video,
  expect(pickOther(items, 'y1', 0.5, 'hyperpop')).toBeNull();                 // and once it shows, it stays
  expect(counts(items, 'a', 400, 'gone')).toEqual({ h1: 100, h2: 100, h3: 100, y1: 100 });   // a set no longer there: every video
});

test('a clip starts anywhere but its last tenth and its last 5 s; a short one at its start', () => {
  expect([startAt(100, 0), startAt(100, 0.5), startAt(100, 1)]).toEqual([0, 45, 90]);
  expect(startAt(20, 1)).toBe(15);
  expect(startAt(4, 0.7)).toBe(0);
});

test("shuffle's lines: once per line however many frames see it; the first look only takes note; a grid stepping back does not pass a line twice", () => {
  // the beats at which a change is due, as frames see them; 4 bars: a line every 16 beats
  const due = (beats: number[], bars = 4) => {
    let furthest: number | null = null;
    return beats.filter((b) => { const c = crossing(furthest, b, bars); furthest = c.furthest; return c.passed; });
  };
  expect(due([20, 21, 31.9, 32, 32.1, 33, 47, 48.5])).toEqual([32, 48.5]);
  expect(due([15, 16.2, 15.8, 16.1, 17])).toEqual([16.2]);   // back over the line and on again: once
  expect(due([0, 49])).toEqual([49]);                         // a jump over several lines: one change
  expect(due([33])).toEqual([]);                              // turned on past a line: from the next one
  expect(due([0, 16, 31.9, 32, 64], 8)).toEqual([32, 64]);    // 8 bars: every 32 beats
});
