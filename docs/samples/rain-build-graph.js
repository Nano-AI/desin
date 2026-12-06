// The rain walk sample, built in the app by script, from footage and a song that may be republished (see
// LICENCE-CHECK.md beside this file): walking alone through rainy Japan, as an old tape of the trip. Every shot
// moves. Nothing is drawn over the footage; the look is the camera and the tape: faded colour, soft lights, a focus
// pull into each shot, a tracking jolt at each cut, a light leak that breathes with the kick. The colour drains as
// the beat comes in until only the shrine red is left.
// The structure is samples/reel6/build-graph.js with the timing moved to this cut: bars of 3.2 s (75 BPM), a shot a
// bar for four bars without drums, then a shot every half bar for four bars with the beat. The formulas are folded
// into the sliders and the parts framed, as samples/reel5/build-graph-v2.js does.
// Run in a tab of the dev app after samples/check/final10-helpers.js: await __pubRain()
window.__pubRain = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h), chain = h.chain.bind(h);
  const got = await h.media('/samples/pub-rain/source.mp4', '/samples/pub-rain/song-excerpt.wav');
  a.setBpm(75); a.setFirstBeat(0);

  // bars since the cut (a bar a shot until bar 4, then half a bar), and 0 to 1 through the shot
  const SINCE = '(bar < 4 ? mod(bar, 1) : mod(bar, 0.5))';
  const SHOT = `(${SINCE} / (bar < 4 ? 1 : 0.5))`;
  const JOLT = `(1 - clamp(${SINCE} * 16, 0, 1))`;                 // 1 at a cut, gone in a fifth of a second
  const BEAT = 'within(bar, 4, 7.65)';                             // the bars with drums, short of the ending
  const END = 'clamp((bar - 7.65) * 3, 0, 1)';                     // the tape giving out at the end
  // a slow push in on every shot, on top of the walk
  const mv = N('move', { zoom: 1, tile: 0 }); P('source', mv); W(C(`0.02 + 0.06 * ${SHOT}`), mv, 'zoom', 1, 2);
  // through bar 3 (the steps up to the red hall) everything but red goes grey, and stays grey
  const red = N('isolate', { hue: 14, range: 32, soft: 0.5 }); P(mv, red); W(C('clamp(bar - 3, 0, 1)'), red, 'amount', 0, 1);
  // the tape's colour: blacks lifted and soft, a little green-blue in the darks and warm in the lights, colour down
  const grade = chain(red, ['exposure', { brightness: 0.05, contrast: 0.9 }], ['colour', { saturation: 0.82 }],
    ['duotone', { amount: 0.22, hue: 190, hue2: 38, brightness: 0.2 }]);
  // the lens: each shot arrives out of focus and comes sharp; lights bloom
  const pull = N('bokeh', { size: 16, lights: 0.7, level: 0.6 }); P(grade, pull);
  W(C(`easeInOut(max(1 - clamp(${SHOT} * (bar < 4 ? 4 : 3), 0, 1), ${END}))`), pull, 'amount', 0, 1);
  const soft = chain(pull, ['soften', { amount: 0.35, size: 26, glow: 0.45 }]);
  // a warm light leak drifting across, a little more on each kick once the beat is in
  const leak = N('leak', { angle: 20, size: 0.7, hue: 28, speed: 0.15 }); P(soft, leak);
  W(C(`0.3 + ${BEAT} * kick * 0.7`), leak, 'amount', 0, 0.45);
  // the tape: its colours a touch apart (more on the kick), a little wear, a tracking jolt at each cut
  const split = N('rgbsplit', { angle: 0 }); P(leak, split); W(C(`0.25 + ${BEAT} * kick * 0.75`), split, 'amount', 0, 0.12);
  const tape = N('vhs'); P(split, tape); W(C(`max(0.1 + 0.9 * ${JOLT}, ${END})`), tape, 'amount', 0, 0.75);
  const post = chain(tape, ['grain', { amount: 0.2, size: 2.2, colour: 0.15, speed: 0.6 }], ['crt', { amount: 0.22 }]);
  const vig = N('vignette', { size: 0.34, soft: 0.8 }); P(post, vig);
  W(C(`0.4 - ${BEAT} * kick * 0.1 + within(bar, 7, 8) * (bar - 7) * 0.4`), vig, 'amount', 0, 1);
  const fade = N('exposure', { contrast: 1 }); P(vig, fade);
  W(C('min(clamp(bar * 4, 0, 1), clamp((8 - bar) * 4, 0, 1))'), fade, 'brightness', -1, 0);
  P(fade, 'out');
  // the rain is the video's own sound: up while the drums are away, down under the beat. Mixed by the app.
  W(C('0.74 - 0.4 * clamp((bar - 3.7) * 3.3, 0, 1)'), 'source', 'sound', 0, 1);
  a.setDuration(25.6);
  // every formula that only moves sliders goes into those sliders, then named frames round each part
  const before = Object.keys(h.nodes()).length;
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  const folded = Object.keys(h.nodes()).length;
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  const gradeIds = []; for (let at = grade; at && at !== mv; at = h.nodes()[at].inputs[0]) gradeIds.push(at);
  const postIds = []; for (let at = post; at && at !== leak; at = h.nodes()[at].inputs[0]) postIds.push(at);
  frame('colour', gradeIds); frame('lens', [pull, soft, leak]); frame('tape', postIds); frame('finish', [vig, fade]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ ...got, duration: p.duration, before, folded, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(h.nodes()).filter((n) => n.type === 'code').length, formulas: Object.values(h.nodes()).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), message: window.__desin.store.get().message });
};
'pub-rain ready';
