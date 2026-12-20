// On its own, so the DSP editor does not load the whole player to make a link. Claude AI.

/** A room's page. (Not ?player=<id>: the app makes that player the active one.) */
export const roomPage = (playerId: string) => ({
  name: "equalizer",
  params: { playerId },
});
