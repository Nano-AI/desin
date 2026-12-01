import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { MAX_NODES } from '../model/graph';
import { REGISTRY, type NodeDef } from '../model/registry';
import type { NodeId, NodeType } from '../model/types';
import { Icon, type IconName } from './icons';
import { picking, registerThumb } from './preview';
import { useApp } from './store';

export interface Point { x: number; y: number }
export interface Box { width: number; height: number }
type Group = NodeDef['group'];

export const GROUPS: Group[] = ['look', 'tone', 'warp', 'blend', 'make', 'music', 'time', 'logic'];
const GLYPH: Partial<Record<Group, IconName>> = { music: 'song', time: 'clock', logic: 'logic' };
// an item is a 64 x 56 box, spaced as a circle 86 across (its diagonal), so no two overlap; the rings' usual radii,
// which rings() widens for many groups and shrinks on a small canvas
const SIZE = 86, INNER = 80, OUTER = 170, UP = -Math.PI / 2;
// the smallest radius at which n items go round a whole ring without overlapping
const least = (n: number) => (n > 1 ? SIZE / (2 * Math.sin(Math.PI / n)) : 0);

// `count` items on an arc of radius r round c, centred on the direction `at` (radians, clockwise on screen from the
// right), neighbours SIZE apart; `spread` is the arc they share out (2π for a whole ring, 0 to sit side by side).
// r must be at least least(count).
function ring(c: Point, count: number, r: number, at: number, spread: number): Point[] {
  const step = count > 1 ? Math.max(2 * Math.asin(Math.min(1, SIZE / (2 * r))), spread / count) : 0;
  return Array.from({ length: count }, (_, i) => {
    const a = at + (i - (count - 1) / 2) * step;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
}

// Where the menu's items stand, round the spot `at` in the canvas `box`. `sizes` holds how many types each group
// offers; `open` is the index of the open group. Groups go round an inner ring, the open group's types on an arc round
// it, centred on that group's direction; with one group, its types are the only ring. Both rings share one centre,
// moved as little as needed to keep the whole menu inside the box. On a box too small for that, the rings shrink, but
// never below the radii at which items would overlap; below that the menu is centred and clipped. Groups too many for
// the inner ring's usual radius widen it, and the outer ring with it.
export function rings(at: Point, box: Box, sizes: number[], open: number | null): { inner: Point[]; outer: Point[] } {
  const one = sizes.length === 1;
  const most = Math.max(0, ...sizes);   // sized for the largest group, so the menu stays put whichever opens
  const room = Math.min(box.width, box.height) / 2 - SIZE / 2;
  const smallest = one ? least(most) : Math.max(least(sizes.length) + SIZE, least(most));
  const outerR = Math.max(smallest, Math.min(one ? Math.max(INNER, least(most)) : OUTER, room));
  const innerR = Math.min(Math.max(INNER, least(sizes.length)), outerR - SIZE);
  const reach = outerR + SIZE / 2;
  const fit = (v: number, size: number) => (size < 2 * reach ? size / 2 : Math.min(size - reach, Math.max(reach, v)));
  const c = { x: fit(at.x, box.width), y: fit(at.y, box.height) };
  if (one) return { inner: [], outer: ring(c, sizes[0], outerR, UP, 2 * Math.PI) };
  const inner = ring(c, sizes.length, innerR, UP, 2 * Math.PI);
  const g = open === null ? null : inner[open];
  return { inner, outer: g ? ring(c, sizes[open!], outerR, Math.atan2(g.y - c.y, g.x - c.x), 0) : [] };
}

// what the tile reached by keyboard shows; the item the menu focuses on opening shows nothing after a mouse
const byKeyboard = (e: FocusEvent<HTMLElement>) => e.currentTarget.matches(':focus-visible');

// The add menu, round the spot `at` in the canvas `box`: a ring of groups, and round it the types of the group pointed
// at. With one group to offer, its types are the only ring. A picture type shows its node's picture (an effect on
// `from`), a number type its value over the next two beats; the one under the pointer, or reached by keyboard, fills
// the result.
export function Picker({ types, from, at, box, onPick, onClose }: {
  types: NodeType[]; from: NodeId; at: Point; box: Box; onPick(type: NodeType): void; onClose(): void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const full = useApp((s) => Object.keys(s.project.nodes).length >= MAX_NODES);
  const groups = GROUPS.filter((g) => types.some((t) => REGISTRY[t].group === g));
  const single = groups.length === 1 ? groups[0] : null;
  const [open, setOpen] = useState<Group | null>(single);
  const shown = types.filter((t) => REGISTRY[t].group === open);
  const aim = useRef(0);   // a pending switch to another group

  // focus moves in, and back where it came from when the menu goes (unless it has moved on); a press outside closes it
  useEffect(() => {
    picking.from = from;   // fixed while the menu is open
    const back = document.activeElement as HTMLElement | null;
    (menu.current!.querySelector<HTMLElement>('button:not(:disabled)') ?? menu.current!).focus();
    const down = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('pointerdown', down, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      clearTimeout(aim.current);
      picking.hover = null;
      if (!document.activeElement || document.activeElement === document.body) back?.focus();
    };
  }, []);
  // a group switched under a focused type takes that type away: focus goes to the open group, and its preview with it
  useEffect(() => {
    if (menu.current!.contains(document.activeElement)) return;
    picking.hover = null;
    menu.current!.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
  }, [open]);
  // Pointing at a group opens it. Once one is open, another opens only after the pointer rests on it for 180 ms, so a
  // pointer on its way to one of the open group's types can cross other groups.
  const point = (g: Group) => {
    clearTimeout(aim.current);
    if (open === null) setOpen(g);
    else if (g !== open) aim.current = window.setTimeout(() => setOpen(g), 180);
  };

  // the items of ring 0 (groups) or ring 1 (types) that can be used
  const items = (level: string) => [...menu.current!.querySelectorAll<HTMLElement>(`[data-ring="${level}"]:not(:disabled)`)];
  // a group picked opens and hands focus to its first type
  const enter = (g: Group) => { clearTimeout(aim.current); flushSync(() => setOpen(g)); items('1')[0]?.focus(); };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = document.activeElement as HTMLElement;
    const level = now.dataset.ring ?? (single ? '1' : '0');
    const round = items(level);
    const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    const i = round.indexOf(now);
    if (d) round[i < 0 ? 0 : (i + d + round.length) % round.length]?.focus();
    else if (e.key === 'Escape' || e.key === 'Backspace') {
      if (level === '1' && !single) menu.current!.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      else onClose();
    } else {
      if (e.key === 'Tab') onClose();   // focus moves on from where the menu was opened
      return;
    }
    e.preventDefault();
  };

  const sizes = groups.map((g) => types.filter((t) => REGISTRY[t].group === g).length);
  const { inner, outer } = rings(at, box, sizes, open === null ? null : groups.indexOf(open));
  const live = (type: NodeType) => (
    <canvas ref={(el) => registerThumb(`+${type}`, el)} width={112} height={REGISTRY[type].family === 'picture' ? 63 : 32} />
  );
  const leave = () => { picking.hover = null; };

  return (
    <div ref={menu} className="radial" role="menu" aria-label="add" tabIndex={-1} onKeyDown={onKeyDown}>
      {!single && groups.map((grp, i) => {
        const glyph = GLYPH[grp];
        return (
          <button key={grp} role="menuitem" aria-label={grp} aria-expanded={open === grp} data-ring="0"
            className={glyph ? 'number' : 'picture'} style={{ left: inner[i].x, top: inner[i].y }}
            onMouseEnter={() => point(grp)} onMouseLeave={() => clearTimeout(aim.current)}
            onFocus={(e) => { if (byKeyboard(e)) setOpen(grp); }} onClick={() => enter(grp)}>
            {glyph ? <Icon name={glyph} /> : live(types.find((t) => REGISTRY[t].group === grp)!)}
            <span>{grp}</span>
          </button>
        );
      })}
      {shown.map((type, i) => (
        <button key={type} role="menuitem" aria-label={REGISTRY[type].label} data-ring="1" className={REGISTRY[type].family}
          style={{ left: outer[i].x, top: outer[i].y }} disabled={full}
          onMouseEnter={() => { picking.hover = type; }} onMouseLeave={leave}
          onFocus={(e) => { if (byKeyboard(e)) picking.hover = type; }} onBlur={leave}
          onClick={() => { onPick(type); onClose(); }}>
          {live(type)}
          <span>{REGISTRY[type].label}</span>
        </button>
      ))}
    </div>
  );
}
