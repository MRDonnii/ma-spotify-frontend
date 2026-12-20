import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyEqualizerMessages } from "./messages";

type Tree = { [key: string]: string | Tree };
const merge = (a: Tree, b: Tree): Tree => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b))
    out[k] = typeof v === "string" ? v : merge((out[k] ?? {}) as Tree, v);
  return out;
};
// every part's own texts, as the app gets them
const texts: Record<string, Tree> = { en: {}, da: {} };
applyEqualizerMessages({
  mergeLocaleMessage: (locale, message) =>
    (texts[locale] = merge(texts[locale], message as Tree)),
});
const { en, da } = texts;

const keys = (tree: object, path = ""): string[] =>
  Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string" ? [path + k] : keys(v as object, `${path}${k}.`),
  );
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(vue|ts)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });

describe("the Equalizer's texts", () => {
  it("are the same in English and Danish, placeholders included", () => {
    expect(keys(da)).toEqual(expect.arrayContaining(keys(en)));
    expect(keys(da)).toHaveLength(keys(en).length);
    const at = (tree: object, path: string) =>
      path
        .split(".")
        .reduce<unknown>(
          (t, k) => (t as Record<string, unknown>)[k],
          tree,
        ) as string;
    for (const key of keys(en))
      expect([
        key,
        at(da, key)
          .match(/\{\d\}/g)
          ?.sort(),
      ]).toEqual([
        key,
        at(en, key)
          .match(/\{\d\}/g)
          ?.sort(),
      ]);
  });

  it("exist for every key the code names", () => {
    const known = new Set(keys(en));
    const code = sources(__dirname)
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    for (const [, key] of code.matchAll(
      /\$t\(\s*["'`](equalizer\.[\w.]+)["'`]/g,
    ))
      expect(known).toContain(key);
  });

  it("stand on their own: nothing is taken from another design", () => {
    for (const file of sources(__dirname))
      expect(readFileSync(file, "utf8")).not.toMatch(/@\/spotify\/|--sp-/);
  });
});
