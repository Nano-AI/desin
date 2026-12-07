import { useRef } from 'react';
import { beatTicks } from '../model/time';
import { missingSong, setBpm, setFirstBeat, setSongOffset } from './actions';
import { Icon } from './icons';
import { media } from './media';
import { store, useApp } from './store';
import { Tip } from './Tip';

const bpmText = (bpm: number) => String(Math.round(bpm * 10) / 10);

// sits under the scrub bar and spans the same project time, so a second of drag is a second of song
export function SongStrip() {
  useApp((s) => s.mediaVersion);   // re-read media when the song changes
  const { duration, bpm, firstBeat, songOffset } = useApp((s) => s.project);
  const drag = useRef<{ x: number; offset: number } | null>(null);
  const missing = useApp(missingSong);
  if (missing) return <span className="missing">drop {missing} again</span>;
  if (!media.songFile) return null;
  const spb = 60 / bpm;
  // the song's beats, live or not (live, timing() is the sound's)
  const ticks = beatTicks(duration, { bpm, firstBeat, songOffset, hits: media.hits });
  const commit = (el: HTMLInputElement) => {
    if (el.value.trim() !== '' && el.value !== bpmText(bpm)) setBpm(Number(el.value));
    el.value = bpmText(store.get().project.bpm);
  };
  // the grid repeats every beat, so a nudge past either end wraps round
  const nudge = (d: number) => setFirstBeat((((firstBeat + d) % spb) + spb) % spb);
  return <>
    <div className="song" role="slider" tabIndex={0} aria-label="song start" aria-valuenow={songOffset}
      aria-valuemin={0} aria-valuemax={Math.max(0, media.songDuration - 0.1)}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowRight' ? spb : e.key === 'ArrowLeft' ? -spb : 0;
        if (d) { e.preventDefault(); setSongOffset(songOffset + d); }
      }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, offset: songOffset }; }}
      onPointerMove={(e) => { const g = drag.current; if (g) setSongOffset(g.offset - ((e.clientX - g.x) / e.currentTarget.clientWidth) * duration); }}
      onLostPointerCapture={() => { drag.current = null; }}>
      <svg viewBox={`0 0 ${duration} 1`} preserveAspectRatio="none"><path d={ticks.map((t) => `M${t} 0V1`).join('')} /></svg>
    </div>
    <div className="beat">
      <label>bpm <input key={bpm} type="number" min={40} max={240} step={0.1} defaultValue={bpmText(bpm)}
        onBlur={(e) => commit(e.target)} onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget)} /></label>
      <span>first beat</span>
      <Tip label="beat earlier"><button aria-label="beat earlier" onClick={() => nudge(-0.01)}><Icon name="earlier" size={16} /></button></Tip>
      <Tip label="beat later"><button aria-label="beat later" onClick={() => nudge(0.01)}><Icon name="later" size={16} /></button></Tip>
    </div>
  </>;
}
