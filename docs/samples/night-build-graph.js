// The night drive sample, built in the app by script, from footage and a song that may be republished (see
// LICENCE-CHECK.md beside this file). Rollers first, then one hard moment a bar: a wheelie, a car park takeover,
// night drift practice. The look keeps it raw: dark, a little tape wear, a camera flash on the cuts, flares off the
// lights. No words, no outline, nothing drawn over the footage.
// The structure is samples/reel5/build-graph-v2.js with the timing moved to this cut: bars of 1.6 s (150 BPM),
// bars 0-1 the rollers, 2-3 the build, 4-11 the drop, bar 11 the tail.
// Run in a tab of the dev app after samples/check/final10-helpers.js: await __pubNight()
window.__pubNight = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h), chain = h.chain.bind(h);
  const got = await h.media('/samples/pub-night/source.mp4', '/samples/pub-night/song-excerpt.wav');
  a.setBpm(150); a.setFirstBeat(0);

  const pick = (from, to, when) => { const s = N('switch'); P(from, s, 0); P(to, s, 1); W(when, s, 'pick', 0, 1); return s; };

  // the timing every part shares
  const DROP = 'within(bar, 4, 11)';
  const HOLD = `(${DROP} * clamp((0.25 - mod(bar, 4)) * 12, 0, 1))`;       // the first beat of bars 4 and 8: the source holds one frame there
  const BURST = `(${DROP} * (1 - clamp(mod(bar, 2) * 11, 0, 1)))`;         // every second bar of the drop, gone in three frames: the static
  const PUSH = '(within(bar, 2, 4) * pow(clamp((bar - 2) / 2, 0, 1), 1.5))';   // 0 to 1 through the build
  // ASCII: the first third of a second of the video
  const SCAN = '(within(bar, 0, 1) * (1 - clamp(bar * 5, 0, 1)))';
  // the grade, the same on every shot: a small lift, blue in the darks and sodium in the lights
  const base = chain('source', ['exposure', { brightness: 0.01, contrast: 1.14 }], ['duotone', { amount: 0.1, hue: 195, hue2: 32, brightness: 0.25 }]);
  // the build pushes in on the centre of the frame, a quarter. After the drop, a small punch on each kick.
  const mv = N('move', { zoom: 1, tile: 0 }); P(base, mv);
  W(C(`${PUSH} * 0.24 + ${DROP} * kick * 0.045`), mv, 'zoom', 1, 2);

  // ASCII in the picture's own colours: big characters that shrink and clear into the shot
  const ascii = N('ascii', { size: 12, green: 0, set: 0 }); P(mv, ascii); W(C(SCAN), ascii, 'size', 9, 22);
  const scan = N('mix', { mode: 0 }); P(mv, scan, 0); P(ascii, scan, 1); W(C(`clamp(${SCAN} * 1.8, 0, 1)`), scan, 'amount', 0, 0.8);
  // 3D: the picture is a card in space. Each held frame arrives leaning back a little and settles flat as the shot
  // starts to move; the last shot leans all the way back and away.
  const card = N('tilt', { angle: 0, turn: 0, speed: 0, size: 1 }); P(scan, card);
  const lean = C(`within(bar, 11, 12) * easeOut(bar - 11) + ${HOLD} * 0.4`);
  W(lean, card, 'angle', 0, 36); W(lean, card, 'turn', 0, -16); W(lean, card, 'size', 1, 0.82);
  const flat = pick(scan, card, C(`within(bar, 11, 12) + step(0.001, ${HOLD})`));
  // 3D on the chase from inside the drift car (bar 7): the picture swings in space with the slide, turning away and
  // back and leaning back a little, close enough to fill the frame
  const SWING = 'sin((bar - 7) * pi)';
  const orbit = N('tilt', { angle: 0, turn: 0, speed: 0, size: 1 }); P(scan, orbit);
  W(C(`abs(${SWING})`), orbit, 'turn', 0, -28);   // always away from the card's own light, which blows out the picture when it turns toward it
  const lift = C(`abs(${SWING})`);
  W(lift, orbit, 'angle', 0, 13); W(lift, orbit, 'size', 1, 1.32);
  const pic = pick(flat, orbit, C('within(bar, 7, 8)'));

  // on every shot: a red and cyan depth split on the kick (wider in the second half of the drop), a little bloom,
  // grain, a tube's curve
  const ana = N('anaglyph', { focus: 0.1, colour: 1 }); P(pic, ana);
  W(C(`${DROP} * kick * (0.7 + 0.3 * within(bar, 8, 11))`), ana, 'amount', 0, 0.34);
  // a camera flash on each cut of the drop, gone in four frames; tape wear all through, and a burst of static every
  // second bar
  const CUT = '(within(bar, 4, 12) * (1 - clamp(mod(bar, 1) * 12, 0, 1)))';
  const flash = N('exposure', { contrast: 1 }); P(ana, flash); W(C(CUT), flash, 'brightness', 0, 0.12);
  const noisy = N('vhs'); P(flash, noisy); W(C(`0.12 + 0.88 * ${BURST}`), noisy, 'amount', 0, 0.7);
  // long blue flares off the brightest lights (headlights, tail lights, floodlit smoke), breathing with the kick
  const flare = N('streaks', { size: 200, threshold: 0.86, angle: 0, hue: 215, colour: 0.85 }); P(noisy, flare);
  W(C(`${DROP} * (0.15 + 0.85 * kick)`), flare, 'amount', 0, 0.32);
  const post = chain(flare, ['glow', { amount: 0.08, size: 18, threshold: 0.8 }], ['grain', { amount: 0.24, size: 1.7, colour: 0.1 }], ['crt', { amount: 0.08 }]);
  // the vignette closes a little through the build, opens on the drop, and closes for good in the tail
  const vig = N('vignette', { size: 0.3, soft: 0.6 }); P(post, vig);
  W(C(`0.42 + ${PUSH} * 0.12 + within(bar, 11, 12) * (bar - 11) * 0.4`), vig, 'amount', 0, 1);

  P(vig, 'out');
  // the video's own sound (the shots whose sound is used: engines, wind and tyres) under the song: mixed by the app
  a.setSlider('source', 'sound', { start: 0.64 });
  // every formula that only moves sliders goes into those sliders, then named frames round each part
  const before = Object.keys(h.nodes()).length;
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  const folded = Object.keys(h.nodes()).length;
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const back = (id, n) => { const ids = []; for (let at = id; at && ids.length < n; at = h.nodes()[at].inputs[0]) ids.push(at); return ids; };
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  frame('grade', back(mv, 3)); frame('opening', [ascii, scan]); frame('3D', [card, flat, orbit, pic]);
  frame('tape wear', [ana, flash, noisy, flare]); frame('finish', back(vig, 4));
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ ...got, duration: p.duration, before, folded, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(h.nodes()).filter((n) => n.type === 'code').length, formulas: Object.values(h.nodes()).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), message: window.__desin.store.get().message });
};
'pub-night ready';
