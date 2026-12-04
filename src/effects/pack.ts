// An effect as plain data. A pack file is `export const name = { type: { ... } } satisfies Record<string, Effect>;`, its
// keys the node types; src/effects/index.ts merges the packs, and the registry, the shaders and the hints take them in.
export type PackGroup = 'look' | 'tone' | 'warp' | 'blend' | 'make' | 'liquid' | 'glass' | 'print' | 'tiles' | 'light' | 'blur' | 'depth';
export type Slider = [name: string, min: number, max: number, step: number, def: number];
export interface Effect {
  group: PackGroup;
  label?: string;        // the name shown, when it is not the type's own name
  inputs?: 0 | 2;        // pictures in: 1 unless given; 0 only in group 'make'
  sliders: Slider[];
  maps?: string[];       // inputs that take only a picture (as ascii's `colour` does)
  hint: string;
  glsl: string;          // everything after the generated prelude: helper functions, then `void main() { ... outColor = opaque(c); }`
}
