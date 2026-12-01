// Line icons on a 24-unit grid, drawn in the text colour with a 1.5 px stroke at any size.
const PATHS = {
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
