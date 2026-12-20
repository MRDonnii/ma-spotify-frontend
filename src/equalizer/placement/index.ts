// What the rest of the Equalizer uses from the placement guide. Only import it from something
// that is loaded when it is needed: the speaker catalogue comes along. Claude AI, 2026-12-20.
export { micPlan, type MicPlan, type MicPoint } from "./micPlan";
export { micText } from "./micText";
export { measureSpots } from "./measureSpots";
export { default as MicSpot } from "./MicSpot.vue";
export { default as RoomSound } from "./RoomSound.vue";
export { default as PlanView } from "./PlanView.vue";
export { wallFacts } from "./wallFacts";
export {
  savedPlacement,
  savedRoomPlan,
  speakerLowestHz,
} from "./usePlacements";
