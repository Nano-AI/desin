import { useEffect, useRef } from 'react';
import { pause, play, seek, setDuration } from './actions';
import { SongStrip } from './SongStrip';
import { clock, store, useApp } from './store';

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export const lengthText = (d: number) => String(Math.round(d * 10) / 10);

export const shouldCommit = (value: string, duration: number) => value.trim() !== '' && value !== lengthText(duration);

export function Timeline() {
  const playing = useApp((s) => s.playing);
  const duration = useApp((s) => s.project.duration);
  const bar = useRef<HTMLInputElement>(null), readout = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (bar.current) bar.current.value = String(clock.t);
      if (readout.current) readout.current.textContent = fmt(clock.t);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  const commit = (el: HTMLInputElement) => { if (shouldCommit(el.value, store.get().project.duration)) setDuration(Number(el.value)); el.value = lengthText(store.get().project.duration); };
  return (
    <div className="timeline">
      <button aria-label={playing ? 'pause' : 'play'} onClick={playing ? pause : play}>{playing ? '❚❚' : '▶'}</button>
      <input ref={bar} className="scrub" type="range" aria-label="position" min={0} max={duration} step={0.01}
        defaultValue={0} onChange={(e) => seek(Number(e.target.value))} />
      <span ref={readout} className="time">0:00</span>
      <label>length <input key={duration} type="number" min={0.1} max={600} step={0.1} defaultValue={lengthText(duration)}
        onBlur={(e) => commit(e.target)} onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget)} /></label>
      <SongStrip />
    </div>
  );
}
