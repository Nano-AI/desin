// A backdrop for a live set, built in the app by script on the demo clip (which ships with the app, so the project
// opens anywhere). Nothing in it depends on the project's length: every move comes from the beat, the kick, the snare
// and the hat, so it runs the same from a song or, with Live on, from a microphone or a shared tab. Turn shuffle on and
// the footage changes under it.
// Four looks, four bars each, round and round: the picture, ASCII in the picture's colours, a wall of bulbs, broken
// video. Over all of them: a punch in on the kick, a colour fringe on the snare, bloom on the kick, a glitch fill in
// the last half bar of every four, and a short flash where the look changes (which also covers a shuffled cut).
// ASCII and the bulbs draw in light on black, so they take the picture with its blacks lifted and its white kept where
// it was; on night footage they would otherwise go nearly black.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __liveBackdrop()
window.__liveBackdrop = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h);
  const before = Object.keys(h.nodes()).length;

  const LOOK = 'mod(floor(bar / 4), 4)';                       // 0 the picture, 1 ascii, 2 bulbs, 3 broken video
  const TURN = '(1 - clamp(mod(bar, 4) * 8, 0, 1))';           // 1 on the bar a look begins, gone in half a beat
  const FILL = 'within(mod(bar, 4), 3.5, 4)';                  // the last half bar of every four
  const pick = (from, to, when) => { const s = N('switch'); P(from, s, 0); P(to, s, 1); W(when, s, 'pick', 0, 1); return s; };

  // the grade, and a small punch in on every kick
  const grade = N('exposure', { brightness: 0, contrast: 1.15 }); P('source', grade);
  W(C(`${TURN} * 0.12`), grade, 'brightness', 0, 1);   // small: on a headlight filling the frame a bigger flash clips to white
  const mv = N('move', { zoom: 1, tile: 0 }); P(grade, mv);
  W(C('kick * 0.06'), mv, 'zoom', 1, 2);

  // the looks
  // blacks lifted to 0.4, white kept at white (brightness 0.2, contrast 0.6): the characters and bulbs fill the dark parts
  // without the lights blowing out
  const lift = N('exposure', { brightness: 0.2, contrast: 0.6 }); P(mv, lift);
  const ascii = N('ascii', { size: 12, green: 0, set: 0 }); P(lift, ascii);
  W(C('kick'), ascii, 'size', 10, 15);
  const bulbs = N('led', { size: 12, shape: 1, glow: 0.6 }); P(lift, bulbs);
  const broken = N('mosh', { size: 16, speed: 3 }); P(mv, broken);
  W(C('0.25 + snare * 0.6'), broken, 'amount', 0, 1);
  const one = pick(mv, ascii, C(`within(${LOOK}, 1, 2)`));
  const two = pick(one, bulbs, C(`within(${LOOK}, 2, 3)`));
  const three = pick(two, broken, C(`within(${LOOK}, 3, 4)`));

  // over every look
  const fringe = N('rgbsplit', { amount: 0, radial: 1 }); P(three, fringe);
  W(C('snare * 0.45'), fringe, 'amount', 0, 1);
  const bloom = N('glow', { size: 28, threshold: 0.6 }); P(fringe, bloom);
  W(C('0.08 + kick * 0.3'), bloom, 'amount', 0, 1);
  const fill = N('glitch', { amount: 0 }); P(bloom, fill);
  W(C(`${FILL} * (0.15 + hat * 0.5)`), fill, 'amount', 0, 1);
  const grain = N('grain', { amount: 0.18 }); P(fill, grain);
  P(grain, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  frame('grade and punch', [grade, mv]); frame('four looks, four bars each', [lift, ascii, bulbs, broken, one, two, three]);
  frame('on the drums', [fringe, bloom, fill, grain]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
