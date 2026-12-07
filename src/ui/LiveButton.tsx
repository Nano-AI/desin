import { useEffect, useRef } from 'react';
import { hint, hinted, setShuffle, startLive, stopLive, toggleShuffle } from './actions';
import { isDesktop } from './desktop';
import { Icon } from './icons';
import { media } from './media';
import { useApp } from './store';
import { Tip } from './Tip';
import { LIVE } from './words';

// the meter's length for a peak level: -60 dBFS to 0 across it
const loudness = (level: number) => Math.max(0, 1 + Math.log10(Math.max(level, 1e-6)) / 3);
const BARS = [4, 8, 16, 32] as const;

// The top bar's Live: off, it offers the inputs there are; on, it is lit (and pressed, to a screen reader), beside it the
// sound's level and tempo, and it offers shuffle (when on, with its bar count) and stop. Shuffle and its count stay open
// to change again; stop closes. The choices are a native popover under it: Esc or a click elsewhere closes it, focus
// goes to its first choice as it opens and back to where it was (Live, when reached by keyboard) as it closes.
export function LiveButton({ busy }: { busy: boolean }) {
  const live = useApp((s) => s.live !== null), shuffle = useApp((s) => s.live?.shuffle ?? 0);
  const menu = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const level = useRef<HTMLSpanElement>(null), bpm = useRef<HTMLSpanElement>(null);
  // the level every frame and the tempo about once a second, written straight to the page
  useEffect(() => {
    if (!live) return;
    let raf = 0, at = -Infinity;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const a = media.live?.analysis;
      if (!a || !level.current || !bpm.current) return;
      level.current.style.transform = `scaleX(${loudness(a.level)})`;
      if (now - at >= 1000) { at = now; bpm.current.textContent = String(Math.round(a.timing().bpm)); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live]);
  // A tab's sound only where it can be had: Chromium-based browsers share it (Firefox and Safari share pictures alone, so
  // every try would end in "no sound"), and navigator.userAgentData is theirs alone; never in the desktop app, whose
  // webview cannot share at all.
  const tab = !isDesktop && 'userAgentData' in navigator && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  // a choice goes with its menu, with no pointer leaving it, so its sentence goes too
  const pick = (act: () => void) => () => { menu.current?.hidePopover(); hint(null); act(); };
  return <>
    <Tip label="Live" narrow><button ref={button} className={live ? 'live on' : 'live'} aria-label="Live" aria-pressed={live} popoverTarget="live-menu" inert={busy}
      {...hinted(live ? LIVE.on : LIVE.hint)}><Icon name="live" /><span>Live</span></button></Tip>
    {live && <span className="listening"><span className="level"><span ref={level} /></span><span><span ref={bpm} /> bpm</span></span>}
    <div ref={menu} id="live-menu" className="menu live-menu" popover="auto" onToggle={(e) => {
      e.currentTarget.toggleAttribute('data-open', e.newState === 'open');   // so F leaves an open menu alone (see App)
      if (e.newState !== 'open') return;
      const r = button.current!.getBoundingClientRect();
      Object.assign(e.currentTarget.style, { left: `${r.left}px`, top: `${r.bottom + 6}px` });
      e.currentTarget.querySelector('button')?.focus();
    }}>
      {live ? <>
        <button aria-pressed={shuffle > 0} onClick={toggleShuffle} {...hinted(LIVE.shuffleHint)}>{LIVE.shuffle}</button>
        {shuffle > 0 && <div className="bars" role="group" aria-label={LIVE.bars}>
          {BARS.map((n) => <button key={n} aria-pressed={shuffle === n} aria-label={LIVE.every(n)} onClick={() => setShuffle(n)}
            {...hinted(LIVE.barsHint)}>{n}</button>)}
        </div>}
        <button onClick={pick(stopLive)} {...hinted(LIVE.stopHint)}>{LIVE.stop}</button>
      </> : <>
        <button onClick={pick(() => startLive('mic'))} {...hinted(LIVE.micHint)}>{LIVE.mic}</button>
        {tab && <button onClick={pick(() => startLive('tab'))} {...hinted(LIVE.tabHint)}>{LIVE.tab}</button>}
      </>}
    </div>
  </>;
}
