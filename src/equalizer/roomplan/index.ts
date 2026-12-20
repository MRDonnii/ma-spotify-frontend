// What the rest of the Equalizer uses from here. Claude AI, 2026-12-20.
export * from "./types";
export {
  floorArea,
  footprint,
  frontOf,
  insideRoom,
  isFree,
  roomVolume,
  roomWalls,
  wallDistance,
  type Wall,
} from "./geometry";
export { resolveSeats, seatsOf } from "./seats";
export { MAX_POSITIONS, recommendCount, type CountAdvice } from "./micCount";
export {
  generalMicSteps,
  suggestMicPositions,
  type MicStep,
} from "./micPositions";
export type { MicPosition } from "./micPlace";
export { surfaceVerdict, type Hardness, type SurfaceVerdict } from "./surfaces";
export { allAdvice, roomAdvice, type Advice, type AdviceKind } from "./advice";
export { impulseFromRecording, impulseOf, type RoomImpulse } from "./impulse";
export {
  averageDecay,
  decayWord,
  estimateDecay,
  type Decay,
  type DecayWord,
} from "./decay";
export { roomSound, type RoomSound, type SoundMessage } from "./combine";
export { planFromPlacement, type PlacementLayout } from "./fromPlacement";
