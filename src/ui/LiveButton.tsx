import { useEffect, useRef } from 'react';
import { hint, hinted, startLive, stopLive } from './actions';
import { isDesktop } from './desktop';
import { Icon } from './icons';
import { media } from './media';
import { useApp } from './store';
import { Tip } from './Tip';
import { LIVE } from './words';

// the meter's length for a peak level: -60 dBFS to 0 across it
const loudness = (level: number) => Math.max(0, 1 + Math.log10(Math.max(level, 1e-6)) / 3);

// The top bar's Live: off, it offers the inputs there are (a tab's sound only in a browser that can share one, never in
// the desktop app, whose webview cannot); on, it is lit, beside it the sound's level and tempo, and it offers stop. The
// choices are a native popover under it: Esc or a click elsewhere closes it, focus goes to its first choice as it opens
// and back to where it was (Live, when reached by keyboard) as it closes.
export function LiveButton({ busy }: { busy: boolean }) {
  const live = useApp((s) => s.live !== null);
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
  const tab = !isDesktop && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  // a choice goes with its menu, with no pointer leaving it, so its sentence goes too
  const pick = (act: () => void) => () => { menu.current?.hidePopover(); hint(null); act(); };
  return <>
    <Tip label="Live" narrow><button ref={button} className={live ? 'live on' : 'live'} aria-label="Live" popoverTarget="live-menu" inert={busy}
      {...hinted(live ? LIVE.on : LIVE.hint)}><Icon name="live" /><span>Live</span></button></Tip>
    {live && <span className="listening"><span className="level"><span ref={level} /></span><span><span ref={bpm} /> bpm</span></span>}
    <div ref={menu} id="live-menu" className="menu live-menu" popover="auto" onToggle={(e) => {
      if (e.newState !== 'open') return;
      const r = button.current!.getBoundingClientRect();
      Object.assign(e.currentTarget.style, { left: `${r.left}px`, top: `${r.bottom + 6}px` });
      e.currentTarget.querySelector('button')?.focus();
    }}>
      {live ? <button onClick={pick(stopLive)} {...hinted(LIVE.stopHint)}>{LIVE.stop}</button> : <>
        <button onClick={pick(() => startLive('mic'))} {...hinted(LIVE.micHint)}>{LIVE.mic}</button>
        {tab && <button onClick={pick(() => startLive('tab'))} {...hinted(LIVE.tabHint)}>{LIVE.tab}</button>}
      </>}
    </div>
  </>;
}
