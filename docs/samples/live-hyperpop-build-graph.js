// Hyperpop for a live set, built in the app by script on the demo clip (which ships with the app, so the project opens
// anywhere; turn shuffle on and the footage changes under it). Loud, saturated and fast, internet-bright: the colour
// pushed hard and its hue jumping with every new look; a new look every two bars (candy, a kaleidoscope, the picture
// tiled, a posterised duotone, big pixels, ASCII dots) and a new one every bar in the last four bars of every sixteen;
// a zoom punch on the kick, datamosh and a pixel burst on the snare, ASCII flashing over the end of each bar, a chromatic
// split that opens on the hats and the kick, sparkle on the lights. No words, no outline. Nothing in it depends on the
// project's length: every move comes from the live bar number and the drums, and the snare's bursts are held to the
// backbeat, so a detector that hears several hits a beat does not leave them on.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __liveHyperpop()
window.__liveHyperpop = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h);
  const before = Object.keys(h.nodes()).length;
  const pick = (from, to, when) => { const s = N('switch'); P(from, s, 0); P(to, s, 1); W(when, s, 'pick', 0, 1); return s; };

  const BUSY = 'within(mod(bar, 16), 12, 16)';                       // the last four bars of every sixteen
  const STEP = `floor(bar / (2 - ${BUSY}))`;                         // a new look every two bars, every bar when busy
  const LOOK = `mod(${STEP}, 6)`;
  const BACK = 'within(mod(bar * 2, 1), 0.5, 0.8)';                  // beats two and four
  const on = (k) => C(`within(${LOOK}, ${k}, ${k + 1})`);

  // internet-bright: lifted and pressed, a punch in on every kick, the colour pushed hard and its hue jumping with the look
  const grade = N('exposure', { brightness: 0.04, contrast: 1.08 }); P('source', grade);
  const mv = N('move', { zoom: 1, tile: 0 }); P(grade, mv); W(C('kick'), mv, 'zoom', 1, 1.12);
  const col = N('colour', { saturation: 1.7 }); P(mv, col);
  W(C(`mod(${STEP} * 67 + 20 * sin(bar * pi / 2), 360)`), col, 'hue', 0, 1);
  // the lights tinted pink and the darks violet, so a white sky turns candy instead of blowing out
  const tint = N('duotone', { amount: 0.25, hue: 260, hue2: 325, brightness: 0.2 }); P(col, tint);

  // the looks
  const kaleido = N('mirror', { segments: 4 }); P(tint, kaleido);
  const tiles = N('move', { zoom: 0.5, tile: 1 }); P(tint, tiles); W(C('kick'), tiles, 'zoom', 0.5, 0.56);
  const duo = N('duotone', { amount: 1, hue: 320, hue2: 55, brightness: 0.35 }); P(tint, duo);
  const poster = N('colour', { saturation: 1.4, levels: 5 }); P(duo, poster);
  const pixels = N('pixelate', { size: 14 }); P(tint, pixels);
  const blocky = N('colour', { saturation: 1.3, levels: 6 }); P(pixels, blocky);
  const lift = N('exposure', { brightness: 0.3, contrast: 0.6 }); P(tint, lift);   // dark footage would leave the dots black
  const dots = N('ascii', { size: 14, green: 0, set: 2 }); P(lift, dots); W(C('kick'), dots, 'size', 14, 20);
  const dotted = N('mix', { mode: 1, amount: 0.9 }); P(tint, dotted, 0); P(dots, dotted, 1);   // the dots over the picture
  let look = pick(tint, kaleido, on(1));
  for (const [k, l] of [[2, tiles], [3, poster], [4, blocky], [5, dotted]]) look = pick(look, l, on(k));

  // over every look: datamosh and a pixel burst on the snare, an ASCII flash on the last sixteenth of each bar, the
  // colours split on the hats and the kick, glow and sparkle on the lights
  const mosh = N('mosh', { size: 24, speed: 4 }); P(look, mosh); W(C(`snare * ${BACK} * 0.9`), mosh, 'amount', 0, 1);
  const burst = N('pixelate'); P(mosh, burst); W(C(`snare * ${BACK}`), burst, 'size', 1, 36);
  const flashChars = N('ascii', { size: 18, green: 0, set: 0 }); P(burst, flashChars);
  // the characters are laid on the picture (added), not swapped for it, so the flash does not black the frame out
  const flash = N('mix', { mode: 1 }); P(burst, flash, 0); P(flashChars, flash, 1); W(C('within(mod(bar, 1), 0.875, 1) * 0.3'), flash, 'amount', 0, 1);
  const split = N('rgbsplit', { radial: 1 }); P(flash, split); W(C('0.1 + hat * 0.35 + kick * 0.25'), split, 'amount', 0, 1);
  const glow = N('glow', { size: 30, threshold: 0.75 }); P(split, glow); W(C('0.1 + kick * 0.15'), glow, 'amount', 0, 1);
  const sparkle = N('sparkle', { size: 40, threshold: 0.8 }); P(glow, sparkle); W(C('0.3 + hat * 0.7'), sparkle, 'amount', 0, 1);
  P(sparkle, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  const switches = []; for (let at = look; at && h.nodes()[at]?.type === 'switch'; at = h.nodes()[at].inputs[0]) switches.push(at);
  frame('bright, punch, colour', [grade, mv, col, tint]); frame('six looks', [kaleido, tiles, duo, poster, pixels, blocky, lift, dots, dotted]);
  frame('a new one every two bars', switches); frame('on the drums', [mosh, burst, flashChars, flash, split, glow, sparkle]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
'live-hyperpop ready';
