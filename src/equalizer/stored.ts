// What a newer build of the app has saved, read by this one. An app that stays open can be older
// than the one on another device, and must not strip what it does not know. Claude AI, 2026-12-20.

/** The fields of a saved object this build does not know, to be carried along as they are.
 *  `known` names every field of T: the compiler asks for the ones that are added. */
export function unknownFields<T>(
  raw: unknown,
  known: Record<keyof T, true>,
): object {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k]) => !(k in known)));
}

/** As text to compare, without the ids of bands, which are new each time an EQ is read. */
export const asText = (v: unknown) =>
  JSON.stringify(v, (key, value: unknown) =>
    key === "id" ? undefined : value,
  );
