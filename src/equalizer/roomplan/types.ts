// A drawn room, as everything that draws it or gives advice from it sees it.
//
// Metres. The origin is the room's top-left corner, x goes right and y goes down. Rotation is
// in degrees clockwise, as CSS and SVG turn things. A piece of furniture is placed by its
// CENTRE; at rotation 0 its back is towards the top of the drawing and its front faces down.
// A speaker at rotation 0 plays down the drawing. Claude AI, 2026-12-20.

export interface Point {
  x: number;
  y: number;
}

export type Corner = "topLeft" | "topRight" | "bottomRight" | "bottomLeft";

/** The corner that is missing from the rectangle in an L-shaped room. */
export interface CutOut {
  corner: Corner;
  /** along x */
  width: number;
  /** along y */
  depth: number;
}

/** The outer walls, and the two that a cut-out corner adds: the horizontal one (along x) and
 *  the vertical one (along y). */
export type WallId =
  "top" | "right" | "bottom" | "left" | "cutHorizontal" | "cutVertical";

/** A part of a wall that is not wall. `open` is an opening without a door, or a whole side
 *  that is open to the next room. */
export interface Opening {
  id: string;
  kind: "window" | "door" | "open";
  wall: WallId;
  /** where it begins: x on a horizontal wall, y on a vertical one, in room coordinates */
  offset: number;
  width: number;
}

export type FloorKind = "unknown" | "wood" | "tiles" | "concrete" | "carpet";
export type WallKind = "unknown" | "plaster" | "brick" | "wood" | "panels";
export type CeilingKind =
  "unknown" | "plaster" | "concrete" | "wood" | "panels";

/** `panels` are made to dampen sound; `unknown` is "don't know". */
export interface Surfaces {
  floor: FloorKind;
  walls: WallKind;
  ceiling: CeilingKind;
}

export interface Room {
  /** along x */
  width: number;
  /** along y */
  depth: number;
  height: number;
  cutOut?: CutOut;
  openings: Opening[];
  surfaces: Surfaces;
}

export type FurnitureKind =
  | "sofa"
  | "cornerSofa"
  | "armchair"
  | "bed"
  | "diningTable"
  | "lowTable"
  | "bookcase"
  | "tvUnit"
  | "rug"
  | "curtains";

export interface Furniture {
  id: string;
  kind: FurnitureKind;
  /** the centre */
  x: number;
  y: number;
  /** side to side, before it is turned */
  width: number;
  /** front to back, before it is turned */
  depth: number;
  /** degrees clockwise */
  rotation: number;
  /** FURNITURE_SIZE when left out */
  height?: number;
  /** a corner sofa's long seat, seen from above at rotation 0; left when left out */
  side?: "left" | "right";
}

export interface Seat extends Point {
  id: string;
  /** 1 is the main seat, then 2, 3 … */
  priority: number;
  /** EAR_HEIGHT when left out */
  earHeight?: number;
  /** the furniture it is part of */
  furnitureId?: string;
}

export interface RoomSpeaker extends Point {
  id: string;
  /** degrees clockwise */
  rotation: number;
  /** of the middle of the speaker */
  height?: number;
  /** the main ones when left out; a subwoofer has no direction to block */
  role?: "main" | "sub";
}

/** Where people listen: one chair, a sofa, several seats, or all over the room. */
export type ListeningUse = "chair" | "sofa" | "several" | "everywhere";

export interface RoomPlan {
  room: Room;
  furniture: Furniture[];
  speakers: RoomSpeaker[];
  seats: Seat[];
  use: ListeningUse;
}

export interface Size {
  width: number;
  depth: number;
  height: number;
}

/** Ordinary sizes to begin with. A dining table's size includes its chairs. */
export const FURNITURE_SIZE: Readonly<Record<FurnitureKind, Size>> = {
  sofa: { width: 2.1, depth: 0.9, height: 0.8 },
  cornerSofa: { width: 2.7, depth: 1.8, height: 0.8 },
  armchair: { width: 0.8, depth: 0.85, height: 0.9 },
  bed: { width: 1.6, depth: 2.05, height: 0.55 },
  diningTable: { width: 1.8, depth: 1.9, height: 0.75 },
  lowTable: { width: 1.1, depth: 0.6, height: 0.45 },
  bookcase: { width: 1.2, depth: 0.35, height: 1.9 },
  tvUnit: { width: 1.6, depth: 0.4, height: 0.5 },
  rug: { width: 2.4, depth: 1.7, height: 0.02 },
  curtains: { width: 2, depth: 0.15, height: 2.3 },
};

/** How deep the seats of a corner sofa are; the rest of its rectangle is free floor. */
export const CORNER_SOFA_SEAT = 0.9;

/** Ear height of a seated person, and the height a phone is held at while standing. */
export const EAR_HEIGHT = 1.05;
export const STANDING_HEIGHT = 1.5;
/** Ear height of someone who lies against the pillows. */
export const BED_EAR_HEIGHT = 0.85;
export const ROOM_HEIGHT = 2.5;
