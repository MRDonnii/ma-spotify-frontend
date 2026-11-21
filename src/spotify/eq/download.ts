/** Saves a text as a file in the browser's downloads. */
export function downloadText(
  name: string,
  text: string,
  type = "text/plain",
): void {
  const url = URL.createObjectURL(
    new Blob([text], { type: `${type};charset=utf-8` }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Text files as Notepad reads them: UTF-16/UTF-8 with a BOM, UTF-8, else Windows-1252. */
export function decodeText(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe)
    return new TextDecoder("utf-16le").decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff)
    return new TextDecoder("utf-16be").decode(b.subarray(2));
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf)
    return new TextDecoder("utf-8").decode(b.subarray(3));
  if (
    b.length >= 4 &&
    b.length % 2 === 0 &&
    b[0] !== 0 &&
    [...b.subarray(0, 128)].every((x, i) => i % 2 === 0 || x === 0)
  ) {
    return new TextDecoder("utf-16le").decode(b);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}
