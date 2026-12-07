import { PACK, type PackType } from '../effects';
import type { Effect } from '../effects/pack';
import type { NodeDef } from '../model/registry';
import type { NodeType } from '../model/types';
import type { NameProblem } from './folders';
import type { IconName } from './icons';

// what each group of nodes is called on screen, what it holds, and its icon
export const GROUP: Record<NodeDef['group'], { label: string; hint: string; icon: IconName }> = {
  look: { label: 'Style', hint: 'Change how the picture is drawn.', icon: 'style' },
  tone: { label: 'Colour', hint: 'Change colours and light.', icon: 'drop' },
  warp: { label: 'Bend', hint: 'Move, mirror and bend the picture.', icon: 'bend' },
  blend: { label: 'Combine', hint: 'Put two pictures together.', icon: 'combine' },
  liquid: { label: 'Liquid', hint: 'Make the picture flow like water, metal or paint.', icon: 'wave' },
  glass: { label: 'Glass', hint: 'Look through ribbed, frosted or broken glass.', icon: 'prism' },
  print: { label: 'Print', hint: 'Draw the picture as ink, pencil or paint.', icon: 'nib' },
  tiles: { label: 'Tiles', hint: 'Build the picture from small pieces.', icon: 'tiles' },
  light: { label: 'Light', hint: 'Add light, grain and colour grades.', icon: 'sun' },
  blur: { label: 'Blur', hint: 'Soften, streak and sharpen.', icon: 'haze' },
  depth: { label: '3D', hint: 'Give the picture depth and turn it in space.', icon: 'cube' },
  make: { label: 'Create', hint: 'Make a picture from nothing.', icon: 'shapes' },
  music: { label: 'Music', hint: 'Numbers that follow the song.', icon: 'song' },
  time: { label: 'Time', hint: 'Numbers that change as the clip plays.', icon: 'clock' },
  logic: { label: 'Maths', hint: 'Combine and compare numbers.', icon: 'maths' },
};

// what each node does, in one short sentence
export const HINT: Record<NodeType, string> = {
  source: 'Your video. The sound slider plays its sound under the song.',
  out: 'What gets exported. Wire the last node here.',
  ascii: 'Turns the picture into text characters.',
  crt: 'An old TV screen: scanlines and glow.',
  pixelate: 'Big square pixels.',
  halftone: 'Newspaper print dots.',
  dither: 'A few flat tones in a dot pattern, like an old game.',
  vhs: 'Worn video tape: tracking lines, colour bleed, grain.',
  glitch: 'Digital tearing and colour breaks.',
  exposure: 'Makes the picture brighter or darker.',
  colour: 'Shifts the hue, the strength and the number of colours.',
  palette: "Recolours the picture with another picture's colours.",
  glow: 'Bright parts shine and spill light.',
  rgbsplit: 'Pulls the red, green and blue apart.',
  edge: 'Keeps only the outlines, like neon.',
  blur: 'Softens the picture.',
  mirror: 'Mirrors the picture into a kaleidoscope.',
  move: 'Zooms, turns, slides and tiles the picture.',
  wave: 'Bends the picture in rolling waves.',
  displace: 'Pushes pixels around using another picture.',
  mix: 'Blends two pictures together.',
  switch: 'Shows one picture or the other.',
  fill: 'A plain colour.',
  gradient: 'A fade between two tones or colours.',
  shape: 'A circle, a polygon or a ring.',
  noise: 'Moving clouds of random texture.',
  beat: 'Jumps to 1 on every beat, then fades.',
  kick: 'Jumps on every kick drum in the song.',
  snare: 'Jumps on every snare hit.',
  hat: 'Jumps on every hi-hat.',
  wobble: 'Swings smoothly up and down with the beat.',
  time: 'Seconds since the start.',
  progress: 'Goes from 0 at the start to 1 at the end.',
  beatcount: 'Counts the beats: 0, 1, 2, 3.',
  random: 'A new random number every few beats.',
  keys: 'A curve you draw over the clip.',
  count: 'Counts how many times a number has jumped above 0.5.',
  total: 'Adds a number up over time, so it keeps growing.',
  value: 'One number you set here and use in many places.',
  add: 'Adds two numbers.',
  multiply: 'Multiplies two numbers.',
  invert: 'Flips a number: 1 becomes 0, 0 becomes 1.',
  greater: '1 when a is bigger than b, otherwise 0.',
  pick: 'Chooses a or b.',
  every: '1 on every nth beat.',
  between: '1 between two times, otherwise 0.',
  normalize: 'Rescales a number so its lowest is 0 and its highest is 1.',
  code: 'Your own maths, with variables and loops.',
  // the packs' (src/effects)
  ...(Object.fromEntries(Object.entries(PACK as Record<string, Effect>).map(([type, e]) => [type, e.hint])) as Record<PackType, string>),
};

// the hint line's text while nothing is pointed at
export const DEFAULT_HINT = 'Right-click the canvas to add a node. Drag from a dot to connect. Click a node to change it.';

// a frame (src/ui/FrameBox.tsx): what it is, and what its name bar does
export const FRAME_HINT = 'A named box round part of the graph.';
export const FRAME_BAR_HINT = 'Drag to move the frame and what is in it. Double-click to rename it.';

// Live (src/ui/LiveButton.tsx): its choices, their sentences in the hint line, and in the message line why it could not
// start or why it stopped. The full-screen button's sentence.
export const LIVE = {
  hint: 'Make the picture follow sound as it happens.',
  on: 'The picture follows the sound as it happens. Press for shuffle, or to stop.',
  mic: 'microphone', micHint: 'Listen through a microphone, or any sound input this computer has.',
  tab: 'screen sound', tabHint: 'Listen to the sound of your whole screen, a window or a tab you share.',
  stop: 'stop', stopHint: 'Stop listening.',
  shuffle: 'shuffle', shuffleHint: 'Change to another video from the library every few bars.',
  bars: 'bars', every: (n: number) => `every ${n} bars`, barsHint: 'How many bars each video shows for.',
  all: 'all', sets: 'videos from', setHint: 'Which videos shuffle draws from: all of them, or one set from the library.',
  lamps: 'kick, snare and hat', lampsLabel: 'kick, snare and hat lamps, each flashing on a hit heard',
  quiet: 'no sound is arriving: check the input and its volume',
  refused: { mic: 'the microphone was not allowed', tab: 'sharing was not allowed' },
  missing: 'no microphone was found',
  silent: 'that share has no sound: share again and tick its sound',
  old: 'live sound needs a newer browser',
  stopped: 'the sound stopped',
  full: 'Show only the result, on the whole screen. F does the same; Esc leaves.',
};

// the library drawer's Add folder, which keeps what it adds in a set named after the folder, and a set's remove button
export const ADD_FOLDER_HINT = 'Keep every video, picture and song in a folder, and in the folders inside it, as a set.';
export const REMOVE_SET = (name: string): string => `remove the set ${name}`;

// the New dialog's heading over the templates made for live
export const FOR_LIVE = 'for live';

// The desktop app's project folders: the start screen's words, why a new project cannot have a name (said under the
// name box), and in the message line the files a project opened could not find, a project the disk refused, and the
// files a Save could not put in the project's folder.
export const PROJECTS = {
  title: 'Projects', choose: 'Choose a projects folder', create: 'New project', other: 'Open another', change: 'Change folder',
  name: 'Name',
  problem: {
    length: 'A name has 1 to 80 characters',
    character: 'A name can\'t hold / \\ : * ? " < > | or invisible characters',
    dot: 'A name can\'t start or end with a dot',
    taken: 'There\'s a folder of that name here already',
  } satisfies Record<NameProblem, string>,
  missing: (names: string[]): string => `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} missing`,
  unmade: 'That project couldn\'t be made',
  unlinked: (names: string[]): string => `${names.join(' and ')} couldn't be put in the project folder`,
};
