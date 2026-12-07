// The night register for a live set, built in the app by script on the demo clip (which ships with the app, so the
// project opens anywhere; turn shuffle on and the footage changes under it). The look of night-build-graph.js with
// nothing tied to the project's length: every move comes from the live bar, the beat, the kick, the snare and the hat,
// with mod(bar, n) for phrases, so it runs the same for hours. Hard on the drums, dark between them: dark grade, a punch
// in and a lift on the kick, the red and cyan split on the kick, flares off the lights, a camera flash on every fourth
// bar line (where shuffle changes the footage), tape wear with a burst of static every second bar. Each phrase of 16 bars
// opens with ASCII in the picture's colours clearing into the shot and builds through its last four bars; in bars 24 to
// 28 of every 32 the picture swings in space. No words, no outline, nothing drawn over the footage.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __liveNight()
window.__liveNight = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h), chain = h.chain.bind(h);
  const before = Object.keys(h.nodes()).length;
  const pick = (from, to, when) => { const s = N('switch'); P(from, s, 0); P(to, s, 1); W(when, s, 'pick', 0, 1); return s; };

  // the timing every part shares, all from the live bar number (which never wraps)
  const CUT = '(1 - clamp(mod(bar, 4) * 12, 0, 1))';                    // every fourth bar line, gone in a third of a beat
  const BURST = '(1 - clamp(mod(bar, 2) * 11, 0, 1))';                  // every second bar line, gone in about four frames
  const SCAN = '(1 - clamp(mod(bar, 16) * 4, 0, 1))';                   // the first quarter bar of every 16
  const BUILD = 'pow(clamp((mod(bar, 16) - 12) / 4, 0, 1), 1.5)';       // 0 to 1 through the last four bars of every 16
  const SWING = 'within(mod(bar, 32), 24, 28)';                         // bars 24 to 28 of every 32

  // the grade: blue in the darks, sodium in the lights; dark between the drums, lifted on the kick
  const grade = N('exposure', { contrast: 1.18 }); P('source', grade); W(C('-0.1 + kick * 0.1'), grade, 'brightness', 0, 1);
  const base = chain(grade, ['duotone', { amount: 0.12, hue: 200, hue2: 32, brightness: 0.2 }]);
  // a push in on the centre through each build, a small punch on every kick
  const mv = N('move', { zoom: 1, tile: 0 }); P(base, mv);
  W(C(`${BUILD} * 0.2 + kick * 0.05`), mv, 'zoom', 1, 2);

  // ASCII in the picture's own colours: big characters that shrink and clear into the shot at each phrase
  const ascii = N('ascii', { size: 12, green: 0, set: 0 }); P(mv, ascii); W(C(SCAN), ascii, 'size', 9, 22);
  const scan = N('mix', { mode: 0 }); P(mv, scan, 0); P(ascii, scan, 1); W(C(`clamp(${SCAN} * 1.8, 0, 1)`), scan, 'amount', 0, 0.85);
  // 3D: in bars 24 to 28 of every 32 the picture swings in space with the bar, turning away and back, leaning back a
  // little, close enough to fill the frame (turned away from the card's own light, which blows the picture out)
  const orbit = N('tilt', { angle: 0, turn: 0, speed: 0, size: 1 }); P(scan, orbit);
  const lift = C('abs(sin(bar * pi))');
  W(lift, orbit, 'turn', 0, -28); W(lift, orbit, 'angle', 0, 13); W(lift, orbit, 'size', 1, 1.32);
  const pic = pick(scan, orbit, C(SWING));

  // on every shot: the red and cyan depth split on the kick, wider in the second half of every eight bars
  const ana = N('anaglyph', { focus: 0.1, colour: 1 }); P(pic, ana);
  W(C('kick * (0.7 + 0.3 * within(mod(bar, 8), 4, 8))'), ana, 'amount', 0, 0.34);
  // a camera flash on every fourth bar line, tape wear all through with a burst of static every second bar and a little
  // on the snare
  const flash = N('exposure', { contrast: 1 }); P(ana, flash); W(C(CUT), flash, 'brightness', 0, 0.1);
  const noisy = N('vhs'); P(flash, noisy); W(C(`0.12 + 0.88 * ${BURST} + snare * 0.15`), noisy, 'amount', 0, 0.7);
  // long blue flares off the brightest lights (headlights, street lights, floodlit smoke), breathing with the kick
  const flare = N('streaks', { size: 200, threshold: 0.86, angle: 0, hue: 215, colour: 0.85 }); P(noisy, flare);
  W(C('0.15 + 0.85 * kick'), flare, 'amount', 0, 0.32);
  const post = chain(flare, ['glow', { amount: 0.08, size: 18, threshold: 0.85 }], ['grain', { amount: 0.24, size: 1.7, colour: 0.1 }], ['crt', { amount: 0.08 }]);
  // the vignette closes through each build and opens on the phrase line
  const vig = N('vignette', { size: 0.3, soft: 0.6 }); P(post, vig);
  W(C(`0.42 + ${BUILD} * 0.14`), vig, 'amount', 0, 1);
  P(vig, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const back = (id, n) => { const ids = []; for (let at = id; at && ids.length < n; at = h.nodes()[at].inputs[0]) ids.push(at); return ids; };
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  frame('grade and punch', back(mv, 3)); frame('ascii at each phrase', [ascii, scan]); frame('3D swing', [orbit, pic]);
  frame('on the drums', [ana, flash, noisy, flare]); frame('finish', back(vig, 4));
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
'live-night ready';
