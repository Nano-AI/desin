import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { MAX_NODES } from '../model/graph';
import { REGISTRY, type NodeDef } from '../model/registry';
import type { NodeId, NodeType } from '../model/types';
import { searchNodes } from './actions';
import { Icon } from './icons';
import { picking, registerThumb } from './preview';
import { useApp } from './store';
import { FRAME_HINT, GROUP, HINT } from './words';

export interface Point { x: number; y: number }
export interface Box { width: number; height: number }
type Group = NodeDef['group'];

export const GROUPS: Group[] = ['look', 'tone', 'light', 'blur', 'warp', 'depth', 'liquid', 'glass', 'print', 'tiles', 'blend', 'make', 'music',
  'time', 'logic'];
// A group's tile is 76 x 60 and an item's 92 x 78. Each ring spaces its tiles by their diagonal and 2 px, as circles
// that hold them, so none overlap. The hub, a circle in the middle, needs a radius of at least 80 for a name and a
// three-line hint.
const GROUP_D = Math.hypot(76, 60) + 2, ITEM_D = Math.hypot(92, 78) + 2, HUB = 80, UP = -Math.PI / 2;
// the smallest radius at which n tiles d apart go round a whole ring
const least = (n: number, d: number) => (n > 1 ? d / (2 * Math.sin(Math.PI / n)) : 0);

// `count` tiles on an arc of radius r round c, centred on the direction `at` (radians, clockwise on screen from the
// right), neighbours d apart; `spread` is the arc they share out (2π for a whole ring, 0 to sit side by side).
// r must be at least least(count, d).
function ring(c: Point, count: number, r: number, at: number, spread: number, d: number): Point[] {
  const step = count > 1 ? Math.max(2 * Math.asin(Math.min(1, d / (2 * r))), spread / count) : 0;
  return Array.from({ length: count }, (_, i) => {
    const a = at + (i - (count - 1) / 2) * step;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
}

// Where the menu stands, round the spot `at` in the canvas `box`: its centre c, the hub's radius, its tiles, and k, the
// scale it is drawn at about c (places and the hub are before scaling). `sizes` holds how many types each group offers;
// `open` is the index of the open group. Groups go round an inner ring, the open group's types on an arc round it,
// centred on that group's direction; with one group, its types are the only ring. The innermost ring is as small as
// its tiles and the hub allow, and the hub fills it, clear of its tiles. A canvas whose shorter side is less than the
// menu needs (about 819 for fifteen groups of ten) draws it smaller to fit, down to 0.7 (0.757 at 620); the centre
// moves as little as needed to keep it inside. Below 0.7 the menu is centred and clipped.
export function rings(at: Point, box: Box, sizes: number[], open: number | null): { c: Point; hub: number; k: number; inner: Point[]; outer: Point[] } {
  const one = sizes.length === 1;
  const most = Math.max(0, ...sizes);   // sized for the largest group, so the menu stays put whichever opens
  const d = one ? ITEM_D : GROUP_D;
  const r = Math.max(HUB + d / 2, least(one ? most : sizes.length, d));
  const outerR = one ? r : Math.max(r + (GROUP_D + ITEM_D) / 2, least(most, ITEM_D));
  const k = Math.min(1, Math.max(0.7, Math.min(box.width, box.height) / (2 * (outerR + ITEM_D / 2))));
  const reach = k * (outerR + ITEM_D / 2);   // as drawn
  const fit = (v: number, size: number) => (size < 2 * reach ? size / 2 : Math.min(size - reach, Math.max(reach, v)));
  const c = { x: fit(at.x, box.width), y: fit(at.y, box.height) };
  // half a tile's spacing in from its ring: inside the circles that hold the tiles. (Not r - 44: a group tile at 45°
  // reaches to r - 48.)
  const hub = r - d / 2;
  if (one) return { c, hub, k, inner: [], outer: ring(c, sizes[0], r, UP, 2 * Math.PI, ITEM_D) };
  const inner = ring(c, sizes.length, r, UP, 2 * Math.PI, GROUP_D);
  const g = open === null ? null : inner[open];
  return { c, hub, k, inner, outer: g ? ring(c, sizes[open!], outerR, Math.atan2(g.y - c.y, g.x - c.x), 0, ITEM_D) : [] };
}

// Whether the pointer, at x, y on the page, has moved at least 6 px from the spot `at` the menu opened at (in the
// canvas, whose corner is at rect.left, rect.top on the page). Until it has, pointing at a tile does not count: the
// tiles start under the pointer.
export const movedFrom = (at: Point, rect: { left: number; top: number }, x: number, y: number): boolean =>
  Math.hypot(x - rect.left - at.x, y - rect.top - at.y) >= 6;

// what the tile reached by keyboard shows; the item the menu focuses on opening shows nothing after a mouse
const byKeyboard = (e: FocusEvent<HTMLElement>) => e.currentTarget.matches(':focus-visible');
// what the hub says: a name, and a line under it
type Words = [string, string];
const FRAME_WORDS: Words = ['frame', FRAME_HINT];

// The add menu, round the spot `at` in the canvas `box`: the hub, a ring of groups, and round it the types of the
// group pointed at. With one group to offer, its types are the only ring. A picture type shows its node's picture (an
// effect on `from`), a number type its value over the next two beats; the one under the pointer, or reached by
// keyboard, fills the result, and the hub says what it is. Letters and digits typed search what is offered, shown as
// one ring. Given onFrame, a frame is offered too: one tile after the groups (the menu is a little wider for it, about
// 851 across), which adds one at once.
// Every tile is always there, so a change of mind mid-motion carries on from where a tile is: those shown at their
// places, the rest folded away and inert, into their group's tile (or the middle). Each stands at the centre c and CSS
// moves it to its place (--x, --y) or folds it into --fx, --fy. Closing hands focus back at once, then folds
// everything back for 160 ms, inert, before onClose.
export function Picker({ types: offered, from, at, box, onPick, onFrame, onClose }: {
  types: NodeType[]; from: NodeId; at: Point; box: Box; onPick(type: NodeType): void; onFrame?: () => void; onClose(): void;
}) {
  // What the menu offers is fixed when it opens. A pick changes the project while the menu folds away, and with it
  // what would be offered (a loose input end now taken); tiles must not vanish or jump mid-fold.
  const [types] = useState(offered);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const back = useRef(document.activeElement as HTMLElement | null);   // where focus was when the menu opened
  // opened from the keyboard (the Add button by Enter or Space), not by a pointer: only then does a tile take focus
  const keyed = useRef(!!back.current?.matches(':focus-visible'));
  const full = useApp((s) => Object.keys(s.project.nodes).length >= MAX_NODES);
  const groups = GROUPS.filter((g) => types.some((t) => REGISTRY[t].group === g));
  const single = groups.length === 1 ? groups[0] : null;
  const [open, setOpen] = useState<Group | null>(single);
  const [query, setQuery] = useState('');
  const [said, setSaid] = useState<Words | null>(null);   // the tile pointed at, or reached by keyboard
  const [closing, setClosing] = useState(false);
  const aim = useRef(0);    // a pending switch to another group
  const shut = useRef(0);   // the close under way
  const moved = useRef(false);                 // the pointer has moved since the menu opened (see movedFrom)
  const over = useRef<Element | null>(null);   // the tile pointed at, once pointing counts
  const found = searchNodes(types, query);

  // focus goes back where it came from (unless it has moved on)
  const close = () => {
    if (shut.current) return;
    clearTimeout(aim.current);
    picking.hover = null;
    const now = document.activeElement;
    if (!now || now === document.body || root.current!.contains(now)) back.current?.focus();
    setClosing(true);
    shut.current = window.setTimeout(onClose, 160);
  };
  const pick = (type: NodeType) => { onPick(type); close(); };

  // a press outside closes the menu; one taken away at once (a menu opened elsewhere, an undo) hands focus back too
  useEffect(() => {
    picking.from = from;   // fixed while the menu is open
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(); };
    // captured on the document, so the move that counts reaches the tile under the pointer too
    const move = (e: PointerEvent) => {
      if (!movedFrom(at, root.current!.getBoundingClientRect(), e.clientX, e.clientY)) return;
      moved.current = true;
      document.removeEventListener('pointermove', move, true);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move, true);
      clearTimeout(aim.current); clearTimeout(shut.current);
      picking.hover = null;
      if (!document.activeElement || document.activeElement === document.body) back.current?.focus();
    };
  }, []);
  // On opening, and as the search changes, focus goes to the menu itself: typing there leaves Enter to add the first
  // match and the hub to say what was found, and from there the first arrow key reaches the first tile. Opened from
  // the keyboard, with nothing typed, it goes to the open group or the first tile instead.
  useEffect(() => {
    if (shut.current) return;
    clearTimeout(aim.current); picking.hover = null; setSaid(null); over.current = null;
    const el = root.current!;
    if (query || !keyed.current) menu.current!.focus();
    else (el.querySelector<HTMLElement>('[aria-expanded="true"]') ?? el.querySelector<HTMLElement>('button:not(:disabled):not([inert])') ?? menu.current!).focus();
  }, [query]);
  // a group switched under a focused type takes that type away: focus goes to the open group, and its preview with it
  useEffect(() => {
    const now = document.activeElement;
    if (shut.current || (root.current!.contains(now) && !now!.closest('[inert]'))) return;
    picking.hover = null;
    root.current!.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
  }, [open]);
  // Pointing at a group opens it. Once one is open, another opens only after the pointer rests on it for 180 ms, so a
  // pointer on its way to one of the open group's types can cross other groups.
  const point = (g: Group) => {
    clearTimeout(aim.current);
    if (open === null) setOpen(g);
    else if (g !== open) aim.current = window.setTimeout(() => setOpen(g), 180);
  };

  // the tiles of ring 0 (groups) or ring 1 (types, or the matches) that can be used
  const items = (level: string) => [...root.current!.querySelectorAll<HTMLElement>(`[data-ring="${level}"]:not(:disabled):not([inert])`)];
  // a group picked opens and hands focus to its first type
  const enter = (g: Group) => { clearTimeout(aim.current); flushSync(() => setOpen(g)); items('1')[0]?.focus(); };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = document.activeElement as HTMLElement;
    const level = now.dataset.ring ?? (single || query ? '1' : '0');
    const round = items(level);
    const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    const i = round.indexOf(now);
    if (d) round[i < 0 ? 0 : (i + d + round.length) % round.length]?.focus();
    // the tiles are buttons, which Space and Enter press: only letters and digits search
    else if (/^[\p{L}\p{N}]$/u.test(e.key) && !(e.ctrlKey || e.metaKey || e.altKey)) setQuery(query + e.key.toLowerCase());
    else if (query && (e.key === 'Backspace' || e.key === 'Escape')) setQuery(e.key === 'Escape' ? '' : query.slice(0, -1));
    else if (query && e.key === 'Enter' && !now.dataset.ring) { if (found[0] && !full) pick(found[0]); }   // on a match, Enter presses it
    else if (e.key === ' ' && !now.dataset.ring) { /* the menu itself has nothing to press, and the page must not scroll */ }
    else if (e.key === 'Escape' || e.key === 'Backspace') {
      if (level === '1' && !single) root.current!.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      else close();
    } else {
      if (e.key === 'Tab') close();   // focus moves on from where the menu was opened
      return;
    }
    e.preventDefault();
  };

  const sizes = groups.map((g) => types.filter((t) => REGISTRY[t].group === g).length);
  const main = rings(at, box, onFrame ? [...sizes, 0] : sizes, open === null ? null : groups.indexOf(open));
  // the matches' ring round the same centre: it is never bigger than the menu's, so it fits where the menu did
  const search = query ? rings(main.c, box, [found.length], 0) : null;
  const { c, k } = main, { hub } = search ?? main;
  const shown = types.filter((t) => REGISTRY[t].group === open);
  // A tile at c, moved to its place `to` (none: folded away) out of `src`, the turn'th of n round its ring. Each sets
  // off up to 12 ms after the one before, so the last of any ring lands within 350 ms.
  const place = (to: Point | null, src: Point, turn: number, n: number) => ({
    left: c.x, top: c.y, '--x': `${(to ?? src).x - c.x}px`, '--y': `${(to ?? src).y - c.y}px`,
    '--fx': `${src.x - c.x}px`, '--fy': `${src.y - c.y}px`, '--delay': `${Math.max(0, turn) * Math.min(12, 50 / (n - 1))}ms`,
  }) as CSSProperties;
  // The pointer moving onto a tile, once moving counts: `act` runs once per visit. On a move rather than an enter, so a
  // tile the pointer was already on before then counts on the next move.
  const onto = (act: () => void) => (e: { currentTarget: Element }) => {
    if (!moved.current || over.current === e.currentTarget) return;
    over.current = e.currentTarget;
    act();
  };
  const leave = () => { over.current = null; picking.hover = null; setSaid(null); };
  const [title, line] = said ?? (!query ? ['Add a node', 'Type to search']
    : found.length ? [`"${query}"`, found.length === 1 ? '1 match' : `${found.length} matches`] : [`Nothing called "${query}"`, '']);

  return (
    <div ref={root} className={closing ? 'radial closing' : 'radial'} inert={closing}>
      <div className="dim" />
      {/* the whole menu, drawn smaller about its centre on a short canvas; its tiles' hit areas shrink with it */}
      <div className="fan" style={{ transformOrigin: `${c.x}px ${c.y}px`, transform: `scale(${k})` }}>
        <div className="hub" aria-live="polite" style={{ left: c.x, top: c.y, width: 2 * hub, height: 2 * hub }}>
          <span>{title}</span>{line && <span>{line}</span>}
        </div>
        <div ref={menu} role="menu" aria-label="add" tabIndex={-1} onKeyDown={onKeyDown}>
          {!single && groups.map((g, i) => {
            const words: Words = [GROUP[g].label, GROUP[g].hint];
            return (
              <button key={g} role="menuitem" aria-label={GROUP[g].label} aria-expanded={open === g} data-ring="0"
                className={query ? 'group away' : 'group'} inert={!!query}
                style={{ ...place(query ? null : main.inner[i], c, i, groups.length), '--g': `var(--g-${g})` } as CSSProperties}
                onPointerMove={onto(() => { point(g); setSaid(words); })} onPointerLeave={() => { clearTimeout(aim.current); leave(); }}
                onFocus={(e) => { if (byKeyboard(e)) { setOpen(g); setSaid(words); } }} onClick={() => enter(g)}>
                <Icon name={GROUP[g].icon} size={24} />
                <span>{GROUP[g].label}</span>
              </button>
            );
          })}
          {onFrame && (
            <button role="menuitem" aria-label="frame" data-ring="0" className={query ? 'group away' : 'group'} inert={!!query}
              style={{ ...place(query ? null : main.inner[groups.length], c, groups.length, groups.length + 1),
                '--g': 'var(--text)' } as CSSProperties}
              onPointerMove={onto(() => { clearTimeout(aim.current); setSaid(FRAME_WORDS); })} onPointerLeave={leave}
              onFocus={(e) => { if (byKeyboard(e)) setSaid(FRAME_WORDS); }} onClick={() => { onFrame(); close(); }}>
              <Icon name="fit" size={24} />
              <span>frame</span>
            </button>
          )}
          {types.map((type) => {
            const turn = query ? found.indexOf(type) : shown.indexOf(type);
            const to = turn < 0 ? null : (search ?? main).outer[turn];
            const src = query || single ? c : main.inner[groups.indexOf(REGISTRY[type].group)];
            const words: Words = [REGISTRY[type].label, HINT[type]];
            return (
              <button key={type} role="menuitem" aria-label={REGISTRY[type].label} data-ring="1"
                className={to ? REGISTRY[type].family : `${REGISTRY[type].family} away`} inert={!to}
                style={place(to, src, turn, query ? found.length : shown.length)} disabled={full}
                onPointerMove={onto(() => { picking.hover = type; setSaid(words); })} onPointerLeave={leave}
                onFocus={(e) => { if (byKeyboard(e)) { picking.hover = type; setSaid(words); } }} onBlur={leave}
                onClick={() => pick(type)}>
                {/* only the tiles shown are drawn, so the preview's turns go round those */}
                <canvas ref={(el) => (to ? registerThumb(`+${type}`, el) : undefined)} width={168} height={94} />
                <span>{REGISTRY[type].label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
