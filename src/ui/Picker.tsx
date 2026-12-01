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

const GROUPS: Group[] = ['picture', 'make', 'music', 'time', 'logic'];
const GLYPH: Partial<Record<Group, IconName>> = { music: 'song', time: 'clock', logic: 'logic' };
// an item is a 64 x 56 box, spaced as a circle 86 across (its diagonal), so no two overlap; the rings are 90 apart
const SIZE = 86, INNER = 80, OUTER = 170, UP = -Math.PI / 2;

// `count` items, each a circle `size` across, on an arc of `radius` round c, centred on the direction `at` (radians,
// clockwise on screen from the right). `spread` is the arc they share out (2π for a whole ring, 0 to sit side by side).
// The radius grows when a whole circle at it cannot hold them. Then all of them move together, as little as needed, to
// lie inside the box.
export function ring(c: Point, count: number, radius: number, size: number, box: Box, at = UP, spread = 0): Point[] {
  const r = count > 1 ? Math.max(radius, size / (2 * Math.sin(Math.PI / count))) : radius;
  const step = count > 1 ? Math.max(2 * Math.asin(Math.min(1, size / (2 * r))), spread / count) : 0;
  const ps = Array.from({ length: count }, (_, i) => {
    const a = at + (i - (count - 1) / 2) * step;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
  const shift = (lo: number, hi: number, max: number) => (lo < 0 ? -lo : hi > max ? max - hi : 0);
  const dx = shift(Math.min(...ps.map((p) => p.x)) - size / 2, Math.max(...ps.map((p) => p.x)) + size / 2, box.width);
  const dy = shift(Math.min(...ps.map((p) => p.y)) - size / 2, Math.max(...ps.map((p) => p.y)) + size / 2, box.height);
  return ps.map((p) => ({ x: p.x + dx, y: p.y + dy }));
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

  // focus moves in, and back where it came from when the menu goes (unless it has moved on); a press outside closes it
  useEffect(() => {
    picking.from = from;   // fixed while the menu is open
    const back = document.activeElement as HTMLElement | null;
    (menu.current!.querySelector<HTMLElement>('button:not(:disabled)') ?? menu.current!).focus();
    const down = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('pointerdown', down, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      picking.hover = null;
      if (!document.activeElement || document.activeElement === document.body) back?.focus();
    };
  }, []);

  // the items of ring 0 (groups) or ring 1 (types) that can be used
  const items = (level: string) => [...menu.current!.querySelectorAll<HTMLElement>(`[data-ring="${level}"]:not(:disabled)`)];
  // a group picked opens and hands focus to its first type
  const enter = (g: Group) => { flushSync(() => setOpen(g)); items('1')[0]?.focus(); };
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

  const c = ring(at, 1, 0, 2 * (OUTER + SIZE / 2), box)[0];   // the whole menu, moved inside the canvas
  const inner = single ? [] : ring(c, groups.length, INNER, SIZE, box, UP, 2 * Math.PI);
  const g = open && !single ? inner[groups.indexOf(open)] : null;
  const outer = g ? ring(c, shown.length, OUTER, SIZE, box, Math.atan2(g.y - c.y, g.x - c.x)) : ring(c, shown.length, INNER, SIZE, box, UP, 2 * Math.PI);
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
            onMouseEnter={() => setOpen(grp)} onFocus={(e) => { if (byKeyboard(e)) setOpen(grp); }} onClick={() => enter(grp)}>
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
