import { describe, expect, it } from "vitest";
import { greetingKey } from "./greeting";

const at = (hour: number) => new Date(2026, 0, 1, hour, 30);

describe("greetingKey", () => {
  it("follows the time of day", () => {
    expect(greetingKey(at(4))).toBe("spotify.greeting_night");
    expect(greetingKey(at(5))).toBe("spotify.greeting_morning");
    expect(greetingKey(at(11))).toBe("spotify.greeting_morning");
    expect(greetingKey(at(12))).toBe("spotify.greeting_afternoon");
    expect(greetingKey(at(18))).toBe("spotify.greeting_evening");
    expect(greetingKey(at(23))).toBe("spotify.greeting_night");
  });
});
