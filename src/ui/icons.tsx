// Line icons on a 24-unit grid, drawn in the text colour with a 1.5 px stroke at any size.
export const PATHS = {
  play: 'M8 5v14l11-7z',
  pause: 'M9 5v14M15 5v14',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  ramp: 'M4 19L20 5',
  song: 'M9 18V5l11-2v13M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0M14 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  export: 'M12 15V3M7 8l5-5 5 5M4 13v8h16v-8',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
  open: 'M3 5h6l2 2h10v12H3z',
  save: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  tidy: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  earlier: 'M15 5l-7 7 7 7',
  later: 'M9 5l7 7-7 7',
  clock: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2',
  logic: 'M3 12h6M9 12l5-6h7M9 12l5 6h7',
  new: 'M6 3h8l4 4v14H6zM14 3v4h4',
  undo: 'M9 15L4 10l5-5M4 10h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 15l5-5-5-5M20 10H9a5 5 0 0 0 0 10h3',
  check: 'M5 12l5 5L19 7',
  // the groups of nodes: a brush, a drop, a warped frame, two rings, three shapes, four signs
  style: 'M19 3l2 2-9 9-2-2zM10 12c-3 0-5 2-5 4.5 0 1.5-1 2.5-2 3.5 3 0 5.5-.5 7-2s2-2.5 2-4',
  drop: 'M12 3c-4 5-6 8-6 11a6 6 0 0 0 12 0c0-3-2-6-6-11z',
  bend: 'M4 6c5 3 11-3 16 0v12c-5-3-11 3-16 0z',
  combine: 'M3 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0M9 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0',
  shapes: 'M3 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M13 3h8v8h-8zM7 13l4 8H3z',
  maths: 'M7 4v6M4 7h6M14 7h6M4.5 14.5l5 5M9.5 14.5l-5 5M14 15h6M14 19h6',
  // the effect groups: waves, a prism splitting a ray, a pen nib, four tiles with one out of line, a sun, three bars
  // fading shorter, a cube
  wave: 'M3 9q2.25-3 4.5 0t4.5 0 4.5 0 4.5 0M3 15q2.25-3 4.5 0t4.5 0 4.5 0 4.5 0',
  prism: 'M12 4l8 15H4zM2 14l5.7-2M16.3 12L22 9M16.3 12H22M16.3 12L22 15',
  nib: 'M9 3h6l3 8-6 10-6-10zM12 21v-7M10.5 12.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  tiles: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 15h7v7h-7z',
  sun: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  haze: 'M4 6h16M6 12h12M9 18h6',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  film: 'M4 3h16v18H4zM8 3v18M16 3v18M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
  // the media library: a stack of frames; a picture: a frame with a hill
  library: 'M4 9h16v11H4zM6 6h12M8 3h8',
  picture: 'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5',
  // live: a point sending out waves; full screen: four corners, each pulled outwards
  live: 'M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M4 4l5 5M20 4l-5 5M20 20l-5-5M4 20l5-5',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
