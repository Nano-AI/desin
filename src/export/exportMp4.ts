import {
  ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, CanvasSink, CanvasSource,
  getFirstEncodableAudioCodec, Input, Mp4OutputFormat, Output, Quality,
} from 'mediabunny';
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

export async function exportMp4(o: {
  project: Project; timing: Timing; sourceFile: File | null; image: HTMLCanvasElement | null;
  songBuffer: AudioBuffer | null; onProgress(done: number, total: number): void; signal: AbortSignal;
}): Promise<{ blob: Blob; frames: number }> {
  const { project, timing, sourceFile, image, songBuffer, onProgress, signal } = o;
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
    // no AAC or Opus encoder: the video still exports, without sound
    const codec = songBuffer && await getFirstEncodableAudioCodec(['aac', 'opus'],
      { numberOfChannels: songBuffer.numberOfChannels, sampleRate: songBuffer.sampleRate, quality });
    const audio = codec ? new AudioSampleSource({ codec, quality }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    if (audio && songBuffer) {
      // ponytail: the whole cut song is held in memory at once (~230 MB for 600 s of 48 kHz stereo); feed it in 1 s pieces if that bites
      const channels = Array.from({ length: songBuffer.numberOfChannels },
        (_, c) => sliceChannel(songBuffer.getChannelData(c), songBuffer.sampleRate, project.songOffset, project.duration));
      const n = channels[0].length;
      const data = new Float32Array(channels.length * n);
      channels.forEach((ch, c) => data.set(ch, c * n));
      // AudioSampleSource.add does not close what it is given
      const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels.length, sampleRate: songBuffer.sampleRate, timestamp: 0 });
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
