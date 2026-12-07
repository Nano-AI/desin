import { LiveAnalysis } from './live';

// where live sound comes from: a microphone (or any input the browser offers, a loopback device too), or a shared tab
export type Input = 'mic' | 'tab';
// a live input being heard: the analysis it feeds, and how to let it go
export interface Listening { analysis: LiveAnalysis; stop(): void }
// why there is none: the person said no, there is no microphone, the share has no sound, or the browser cannot listen
export type NotListening = 'refused' | 'missing' | 'silent' | 'old';

// An AudioWorklet hands the page every block the audio thread hears, in order, so none is lost however slowly the page
// draws (an analyser would be read from the page's clock, which can skip or repeat a block). Its input is mixed to one
// channel, as analyse() mixes a song. Its one output, which it never writes, goes through a gain of exactly 0 to the
// speakers in every browser: a node that leads nowhere is not sure to be run (WebKit's, the desktop app's, may not), one
// that leads to the speakers is, and nothing is heard.
const TAP = `registerProcessor('desin-tap', class extends AudioWorkletProcessor {
  process([input]) { if (input[0]) { const x = input[0].slice(); this.port.postMessage(x, [x.buffer]); } return true; }
});`;

// the browser's voice processing eats the beat
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

// Asks for the input, then feeds what it hears to a new LiveAnalysis until stop(). `ended` is called if the sound stops
// by itself (the person stops sharing, the device goes away), never after stop(); a track that ended before it was
// listened to is told of before this returns. Whatever fails once the browser has granted the input lets go of every
// track got and the audio context before saying why. While listening the screen is kept awake where the browser can,
// one request at a time, asked again each time the page is shown; a refusal of that is ignored.
export async function listen(input: Input, ended: () => void): Promise<Listening | NotListening> {
  // Made before the first wait, inside the press that asked for it, so the browser lets it run; resumed in case it starts
  // suspended all the same, and again once the page is capturing, which browsers let play with no press (a script that
  // asks, as a test does). A resume the close overtakes is let go.
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { return 'old'; }
  ctx.resume().catch(() => {});
  let stream: MediaStream;
  try {
    stream = await (input === 'mic'
      ? navigator.mediaDevices.getUserMedia({ audio: RAW })
      // A tab, a window or the whole screen, with system sound where the browser can give it, the shared tab still heard
      // where it plays (members a browser does not know are ignored). The picture comes too, as it must.
      : navigator.mediaDevices.getDisplayMedia({
        video: true, audio: { ...RAW, suppressLocalAudioPlayback: false }, systemAudio: 'include',
      } as DisplayMediaStreamOptions));
  } catch (e) {
    void ctx.close().catch(() => {});
    return input === 'mic' && (e as Error).name === 'NotFoundError' ? 'missing' : 'refused';
  }
  // Every track, the share's picture too: that is kept, never read, until stop, as some browsers end a share once its
  // last picture track stops.
  const quit = () => { stream.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => {}); };
  const [track] = stream.getAudioTracks();
  if (!track) { quit(); return 'silent'; }
  const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
  let tap: AudioWorkletNode, analysis: LiveAnalysis;
  try {
    ctx.resume().catch(() => {});
    await ctx.audioWorklet.addModule(url);
    tap = new AudioWorkletNode(ctx, 'desin-tap', { outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    const a = analysis = new LiveAnalysis(ctx.sampleRate);
    // ponytail: analysed on the page's thread (about 8 ms a second of sound) as each block arrives; a long stall there
    // (a song being analysed) makes hits late, never lost. Move LiveAnalysis into a worker if that ever shows.
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => a.push(e.data);
    const silence = ctx.createGain();
    silence.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(tap).connect(silence).connect(ctx.destination);
  } catch { quit(); return 'old'; } finally { URL.revokeObjectURL(url); }
  track.addEventListener('ended', ended);

  let lock: WakeLockSentinel | null = null, held = true, asking = false;
  const wake = () => {
    if (asking || lock?.released === false || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    asking = true;
    navigator.wakeLock.request('screen')
      .then((l) => { if (held) lock = l; else void l.release().catch(() => {}); }, () => {})
      .finally(() => { asking = false; });
  };
  wake();
  document.addEventListener('visibilitychange', wake);
  const listening: Listening = {
    analysis,
    stop() {
      track.removeEventListener('ended', ended);
      tap.port.onmessage = null;
      tap.port.close();
      quit();
      held = false;
      document.removeEventListener('visibilitychange', wake);
      lock?.release().catch(() => {});
    },
  };
  if (track.readyState === 'ended') ended();
  return listening;
}
