import vuetify from "@/plugins/vuetify";

/** The Spotify layout's accent, set here instead of in plugins/vuetify.ts so
 *  upstream can change its theme colours without a rebase conflict. */
/** The light one is darker: it is also text, on white. */
const ACCENTS = { light: "#0f7a36", dark: "#1db954" };

for (const [name, accent] of Object.entries(ACCENTS)) {
  const theme = vuetify.theme.themes.value[name];
  if (theme) theme.colors.primary = accent;
}
// white panels on the grey frame, and the phone's status bar follows
const light = vuetify.theme.themes.value.light;
if (light) light.colors.background = "#ffffff";
