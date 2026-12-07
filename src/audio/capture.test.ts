import { afterEach, expect, test, vi } from 'vitest';
import { listen, type Listening } from './capture';

afterEach(() => { vi.unstubAllGlobals(); });

// A browser enough for listen(): an audio context, a worklet node, a microphone or share that grants tracks of `kinds`
// (its sound track already ended where `ended` says), the page's visibility and a wake lock whose requests wait for the
// test. `fail`: the step that throws once the input is granted. What was let go, closed and asked is recorded.
function browser(o: { kinds?: string[]; ended?: boolean; fail?: 'context' | 'module' | 'source' } = {}) {
  const seen = {
    stopped: [] as string[], closed: 0, portClosed: 0, asked: null as unknown, requests: 0,
    locks: [] as { released: boolean }[], grant: [] as (() => void)[],
  };
  const tracks = (o.kinds ?? ['audio']).map((kind) => ({
    kind, readyState: o.ended && kind === 'audio' ? 'ended' : 'live', stop() { seen.stopped.push(kind); }, addEventListener() {}, removeEventListener() {},
  }));
  const stream = { getTracks: () => tracks, getAudioTracks: () => tracks.filter((t) => t.kind === 'audio') };
  const node = () => ({ gain: { value: 1 }, connect: (next: unknown) => next });
  vi.stubGlobal('AudioContext', class {
    sampleRate = 48000; destination = {};
    audioWorklet = { addModule: async () => { if (o.fail === 'module') throw new Error('no worklet'); } };
    constructor() { if (o.fail === 'context') throw new Error('no context'); }
    async resume() {}
    async close() { seen.closed++; }
    createGain = node;
    createMediaStreamSource() { if (o.fail === 'source') throw new Error('no source'); return node(); }
  });
  vi.stubGlobal('AudioWorkletNode', class { port = { onmessage: null, close() { seen.portClosed++; } }; connect(next: unknown) { return next; } });
  const heard = new Map<string, () => void>();
  vi.stubGlobal('document', {
    visibilityState: 'visible', addEventListener: (type: string, f: () => void) => heard.set(type, f), removeEventListener: (type: string) => heard.delete(type),
  });
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => stream, getDisplayMedia: async (asked: unknown) => { seen.asked = asked; return stream; } },
    wakeLock: {
      request: () => {
        seen.requests++;
        return new Promise((resolve) => seen.grant.push(() => {
          const lock = { released: false, release: async () => { lock.released = true; } };
          seen.locks.push(lock); resolve(lock);
        }));
      },
    },
  });
  return { seen, shown: () => heard.get('visibilitychange')?.() };
}
const settle = () => new Promise((r) => setTimeout(r));

test('once the input is granted, a failure halfway lets go of every track and the context before saying why', async () => {
  for (const fail of ['module', 'source'] as const) {
    const { seen } = browser({ kinds: ['audio', 'video'], fail });
    expect(await listen('tab', () => {}), fail).toBe('old');
    expect([seen.stopped, seen.closed], fail).toEqual([['audio', 'video'], 1]);
  }
  browser({ fail: 'context' });
  expect(await listen('mic', () => {})).toBe('old');
  const { seen } = browser({ kinds: ['video'] });   // a share with no sound
  expect(await listen('tab', () => {})).toBe('silent');
  expect([seen.stopped, seen.closed]).toEqual([['video'], 1]);
});

test("a share asks for system sound and keeps the shared tab heard; its picture is kept until stop, which lets every track, the worklet's port and the context go", async () => {
  const { seen } = browser({ kinds: ['audio', 'video'] });
  const got = await listen('tab', () => {}) as Listening;
  expect(seen.asked).toEqual({
    video: true, systemAudio: 'include',
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
  });
  expect(seen.stopped).toEqual([]);
  got.stop();
  expect([seen.stopped, seen.portClosed, seen.closed]).toEqual([['audio', 'video'], 1, 1]);
});

test('a track that ended before it was listened to is told of at once', async () => {
  browser({ ended: true });
  const ended = vi.fn();
  await listen('mic', ended);
  expect(ended).toHaveBeenCalledOnce();
});

test('one wake-lock request at a time, asked again only once the browser has let the last go; none held after stop', async () => {
  const { seen, shown } = browser();
  const got = await listen('mic', () => {}) as Listening;
  shown();                                   // shown while the first is still asked for: not asked again
  expect(seen.requests).toBe(1);
  seen.grant[0](); await settle();
  shown();                                   // held: not asked again
  expect(seen.requests).toBe(1);
  seen.locks[0].released = true;             // hidden: the browser let it go
  shown();
  seen.grant[1](); await settle();
  expect(seen.requests).toBe(2);
  got.stop(); await settle();
  expect(seen.locks.map((l) => l.released)).toEqual([true, true]);
  // a request still asked for at stop is let go as it comes
  const next = browser();
  (await listen('mic', () => {}) as Listening).stop();
  next.seen.grant[0](); await settle();
  expect(next.seen.locks.map((l) => l.released)).toEqual([true]);
});
