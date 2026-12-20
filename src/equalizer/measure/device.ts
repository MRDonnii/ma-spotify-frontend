// What a measurement was made with, as a name the user recognises. Claude AI, 2026-12-20.
const DEVICE_KEY = "sp-eq-measure-device";

/** "iPhone", "iPad", "Android" or "" (a computer; its name is a translated text). */
export function deviceName(
  nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator,
): string {
  const ua = nav.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  // an iPad presents itself as a Mac, but no Mac has a touch screen
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1))
    return "iPad";
  if (/Android/.test(ua)) return "Android";
  return "";
}

/** The name used last in this browser, else the kind of device. */
export const rememberedDevice = (computer: string) =>
  localStorage.getItem(DEVICE_KEY) || deviceName() || computer;
export const rememberDevice = (name: string) =>
  localStorage.setItem(DEVICE_KEY, name);
