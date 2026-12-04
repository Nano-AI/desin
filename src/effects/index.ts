import { bend } from './bend';
import { blurs } from './blurs';
import { depth } from './depth';
import { extras } from './extras';
import { glass } from './glass';
import { hud } from './hud';
import { light } from './light';
import { liquid } from './liquid';
import { print } from './print';
import { tiles } from './tiles';

// every pack's effects, in this order after the types there were before them
export const PACK = { ...liquid, ...bend, ...blurs, ...glass, ...light, ...print, ...tiles, ...depth, ...extras, ...hud };
export type PackType = keyof typeof PACK;
