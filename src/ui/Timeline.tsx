import { useEffect, useRef } from 'react';
import { pause, play, seek, setDuration } from './actions';
import { Icon } from './icons';
import { media } from './media';
import { SongStrip } from './SongStrip';
import { clock, store, useApp } from './store';
import { Tip } from './Tip';

// m:ss
export const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// where the playhead is, out of the project's length; live, which has no end, the time alone
export const clockText = (t: number, duration?: number) => (duration === undefined ? fmt(t) : `${fmt(t)} / ${fmt(duration)}`);

export const lengthText = (d: number) => String(Math.round(d * 10) / 10);

// a number box commits on Enter or on leaving it, unless it is empty or still reads what it showed
export const shouldCommit = (value: string, shown: string) => value.trim() !== '' && value !== shown;

export function Timeline() {
  const playing = useApp((s) => s.playing);
  const duration = useApp((s) => s.project.duration);
  const live = useApp((s) => s.live !== null);
  const bar = useRef<HTMLInputElement>(null), readout = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (bar.current) bar.current.value = String(clock.t);
      // live, the whole time heard, which the playhead loops within
      const heard = media.live?.analysis.seconds;
      if (readout.current) readout.current.textContent = clockText(heard ?? clock.t, heard === undefined ? store.get().project.duration : undefined);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  const commit = (el: HTMLInputElement) => { if (shouldCommit(el.value, lengthText(store.get().project.duration))) setDuration(Number(el.value)); el.value = lengthText(store.get().project.duration); };
  // live, the sound is the clock: nothing here moves it
  return (
    <div className="timeline" inert={live}>
      <Tip label={playing ? 'pause' : 'play'}>
        <button className="play" aria-label={playing ? 'pause' : 'play'} onClick={playing ? pause : play}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
      </Tip>
      <input ref={bar} className="scrub" type="range" aria-label="position" min={0} max={duration} step={0.01}
        defaultValue={0} onChange={(e) => seek(Number(e.target.value))} />
      <span ref={readout} className="time">{clockText(0, duration)}</span>
      <label>length <input key={duration} type="number" min={0.1} max={600} step={0.1} defaultValue={lengthText(duration)}
        onBlur={(e) => commit(e.target)} onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget)} /></label>
      <SongStrip />
    </div>
  );
}
