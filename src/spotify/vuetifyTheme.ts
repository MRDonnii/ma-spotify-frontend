import vuetify from "@/plugins/vuetify";

/** The Spotify layout's accent, set here instead of in plugins/vuetify.ts so
 *  upstream can change its theme colours without a rebase conflict. */
const ACCENT = "#1db954";

for (const name of ["light", "dark"]) {
  const theme = vuetify.theme.themes.value[name];
  if (theme) theme.colors.primary = ACCENT;
}
