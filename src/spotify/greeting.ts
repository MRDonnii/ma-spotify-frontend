/** Translation key of the time-of-day greeting shown on the home page. */
export type GreetingKey =
  | "spotify.greeting_morning"
  | "spotify.greeting_afternoon"
  | "spotify.greeting_evening"
  | "spotify.greeting_night";

const MORNING_START = 5;
const AFTERNOON_START = 12;
const EVENING_START = 18;
const NIGHT_START = 23;

export function greetingKey(date: Date = new Date()): GreetingKey {
  const hour = date.getHours();
  if (hour >= NIGHT_START || hour < MORNING_START)
    return "spotify.greeting_night";
  if (hour < AFTERNOON_START) return "spotify.greeting_morning";
  if (hour < EVENING_START) return "spotify.greeting_afternoon";
  return "spotify.greeting_evening";
}
