import {
  ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, CanvasSink, CanvasSource,
  getFirstEncodableAudioCodec, Input, Mp4OutputFormat, Output, Quality,
} from 'mediabunny';
import { drivesOf } from '../model/params';
import { frameTimes, sourceTime } from '../model/time';
import type { Project, Timing } from '../model/types';
import { Engine } from '../render/engine';

export function canExport(): boolean {
  return typeof VideoEncoder !== 'undefined';
}

export function exportSize(width: number, height: number): [number, number] {
  if (!(width > 0 && height > 0)) return [1280, 720];
  const long = Math.max(width, height), cap = Math.min(1920, long);
  // multiply before dividing so the long side lands exactly on the cap
  const even = (v: number) => Math.max(2, Math.floor((v * cap) / long / 2) * 2);
  return [even(width), even(height)];
}

export function sliceChannel(data: Float32Array, sampleRate: number, offset: number, duration: number): Float32Array {
  const out = new Float32Array(Math.max(0, Math.round(duration * sampleRate)));
  const start = Math.round(offset * sampleRate);
  const from = Math.max(0, start), to = Math.min(data.length, start + out.length);
  if (to > from) out.set(data.subarray(from, to), from - start);
  return out;
}

// past 0.8 a sum bends toward 1 instead of cutting off flat: a loud song under a loud sound distorts less
const soft = (x: number): number => {
  const a = Math.abs(x);
  return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
};

// The audio track: the song (its channels cut to the project, or null for none) with the video's own sound under it,
// both at `rate`. The sound is scaled by `levels`, the sound slider's value every 1/100 s (read linearly between), and
// loops every `sourceLength` seconds as the picture does; the sum is kept within -1..1 (softly, see soft). The track has the song's
// channels, else the sound's; a mono sound is copied into each.
// ponytail: a stereo sound under a mono song keeps its left channel only; average them if that is ever heard
export function mixSound(song: Float32Array[] | null, sound: Float32Array[], rate: number, sourceLength: number,
  levels: Float32Array, duration: number): Float32Array[] {
  const n = Math.max(0, Math.round(duration * rate)), last = levels.length - 1;
  return Array.from({ length: song?.length ?? sound.length }, (_, c) => {
    const out = new Float32Array(n), from = sound[Math.min(c, sound.length - 1)];
    for (let i = 0; i < n; i++) {
      const x = (i * 100) / rate, k = Math.min(Math.floor(x), last), lo = levels[k];
      const level = lo + (levels[Math.min(k + 1, last)] - lo) * (x - k);
      const s = from[Math.floor(sourceTime(i / rate, sourceLength) * rate)] ?? 0;
      out[i] = soft((song?.[c][i] ?? 0) + s * level);
    }
    return out;
  });
}

// soundBuffer: the video's own sound, decoded at the song's rate (any, with no song); mixed under the song wherever the
// source's sound slider is above 0
export async function exportMp4(o: {
  project: Project; timing: Timing; sourceFile: File | null; image: HTMLCanvasElement | null;
  songBuffer: AudioBuffer | null; soundBuffer?: AudioBuffer | null; onProgress(done: number, total: number): void; signal: AbortSignal;
}): Promise<{ blob: Blob; frames: number }> {
  const { project, timing, sourceFile, image, songBuffer, soundBuffer, onProgress, signal } = o;
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  const engine = new Engine(canvas);
  const input = sourceFile && !image ? new Input({ source: new BlobSource(sourceFile), formats: ALL_FORMATS }) : null;
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  try {
    const track = input && await input.getPrimaryVideoTrack();
    if (input && !track) throw new Error('no video track');
    // CanvasSink draws each frame upright at the display size, as the preview's video element shows it
    const [sw, sh] = track
      ? [await track.getDisplayWidth(), await track.getDisplayHeight()]
      : [image?.width ?? 0, image?.height ?? 0];
    const fps = track ? Math.min(60, Math.max(1, Math.round((await track.computeFrameRateMetrics()).averageFrameRate))) : 30;
    const first = track ? await track.getFirstTimestamp() : 0;
    const length = track ? (await track.computeDuration()) - first : 0;
    const times = frameTimes(project.duration, fps);
    engine.setSize(...exportSize(sw, sh));

    const quality = new Quality('high');
    const video = new CanvasSource(canvas, { codec: 'avc', quality });
    output.addVideoTrack(video, { frameRate: fps });
    // the video's sound only where its slider is ever above 0: else the audio is the song's alone, as it always was
    const levels = soundBuffer && track ? Float32Array.from({ length: Math.ceil(project.duration * 100) + 1 },
      (_, k) => drivesOf(project, 'source', k / 100, timing).sound.value) : null;
    const sound = levels?.some((v) => v > 0) ? soundBuffer : null;
    const heard = songBuffer ?? sound;   // what sets the track's channels and rate
    // no AAC or Opus encoder: the video still exports, without sound
    const codec = heard && await getFirstEncodableAudioCodec(['aac', 'opus'],
      { numberOfChannels: heard.numberOfChannels, sampleRate: heard.sampleRate, quality });
    const audio = codec ? new AudioSampleSource({ codec, quality }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    if (audio && heard) {
      // ponytail: the whole cut song is held in memory at once (~230 MB for 600 s of 48 kHz stereo, a copy more with the
      // video's sound mixed in); feed it in 1 s pieces if that bites
      const cut = songBuffer && Array.from({ length: songBuffer.numberOfChannels },
        (_, c) => sliceChannel(songBuffer.getChannelData(c), songBuffer.sampleRate, project.songOffset, project.duration));
      // ponytail: the decoded sound is taken to start with the picture's first frame; offset it by the two tracks' first
      // timestamps if a video's sound is ever heard early or late
      const channels = sound && levels ? mixSound(cut, Array.from({ length: sound.numberOfChannels }, (_, c) => sound.getChannelData(c)),
        heard.sampleRate, length, levels, project.duration) : cut!;   // with no sound mixed, heard is the song
      const n = channels[0].length;
      const data = new Float32Array(channels.length * n);
      channels.forEach((ch, c) => data.set(ch, c * n));
      // AudioSampleSource.add does not close what it is given
      const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels.length, sampleRate: heard.sampleRate, timestamp: 0 });
      try { await audio.add(sample); } finally { sample.close(); }
      audio.close();
    }

    // one decode pipeline for all frames; it restarts at a key frame whenever the looped time goes backwards
    const frames = track && new CanvasSink(track, { poolSize: 1 }).canvasesAtTimestamps(times.map((t) => first + sourceTime(t, length)));
    for (let i = 0; i < times.length; i++) {
      signal.throwIfAborted();
      const frame = frames ? (await frames.next()).value?.canvas ?? null : image;
      engine.renderGraph(project, times[i], timing, frame, sw, sh, [], !frames);
      engine.present('out');
      // the canvas has no preserved drawing buffer: add() must capture it now, before anything awaits
      await video.add(times[i], 1 / fps);
      onProgress(i + 1, times.length);
    }
    await output.finalize();
    signal.throwIfAborted();
    return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), frames: times.length };
  } finally {
    if (output.state !== 'finalized') await output.cancel();
    input?.dispose();
    engine.dispose();
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
