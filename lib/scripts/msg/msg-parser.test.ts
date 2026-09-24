import { describe, expect, test } from "bun:test";
import { parseDir } from "./msg-parser";
import type { CompoundFile } from "./compound-file/compound-file";
import type { DirectoryEntry } from "./compound-file/directory/types/directory-entry";

// Exercise the property reader with streams split across sector boundaries.
function parseStreams(streams: Record<string, Uint8Array>, codepage?: number) {
  const properties = new Uint8Array(codepage ? 16 : 0);
  if (codepage) {
    const view = new DataView(properties.buffer);
    view.setUint32(0, 0x3fde0003, true);
    view.setUint32(8, codepage, true);
  }
  const entries = new Map<string, DirectoryEntry>();
  const chunks = { "__properties_version1.0": properties, ...streams };
  let offset = 0;
  for (const [entryName, bytes] of Object.entries(chunks)) {
    entries.set(entryName.toLowerCase(), { entryName, startingSectorLocation: offset, streamSize: BigInt(bytes.length) } as DirectoryEntry);
    offset += bytes.length;
  }
  const buffer = new Uint8Array(offset);
  offset = 0;
  for (const bytes of Object.values(chunks)) { buffer.set(bytes, offset); offset += bytes.length; }
  const file = {
    view: new DataView(buffer.buffer),
    directory: { get: (name: string) => entries.get(name.toLowerCase()) },
    readStream(entry: DirectoryEntry, callback: (offset: number, bytes: number) => void) {
      const size = Number(entry.streamSize);
      const step = entry.entryName === "__properties_version1.0" ? 16 : 3;
      for (let i = 0; i < size; i += step) callback(entry.startingSectorLocation + i, Math.min(step, size - i));
    },
  } as unknown as CompoundFile;
  return parseDir(file, { childId: 0 } as DirectoryEntry).content;
}

describe("message body formats", () => {
  test("reads Unicode across chunks and removes the terminating null", () => {
    const bytes = new Uint8Array(Buffer.from("Olá 😀\0", "utf16le"));
    expect(parseStreams({ "__substg1.0_1000001F": bytes }).body).toBe("Olá 😀");
  });
  test("falls back to ANSI body", () => {
    expect(parseStreams({ "__substg1.0_1000001E": new Uint8Array([79, 108, 225, 0]) }).body).toBe("Olá");
  });
  test("prefers Unicode when both text streams exist", () => {
    expect(parseStreams({
      "__substg1.0_1000001F": new Uint8Array(Buffer.from("Unicode", "utf16le")),
      "__substg1.0_1000001E": new TextEncoder().encode("ANSI"),
    }).body).toBe("Unicode");
  });
  test("reads binary HTML with its declared code page", () => {
    const html = "<p>Olá 😀</p>";
    const content = parseStreams({ "__substg1.0_10130102": new TextEncoder().encode(html) }, 65001);
    expect(content.body).toBeUndefined();
    expect(content.bodyHTML).toBe(html);
  });
  test("reads UTF-8 ANSI streams across multibyte characters", () => {
    expect(parseStreams({ "__substg1.0_1000001E": new TextEncoder().encode("Olá 😀") }, 65001).body).toBe("Olá 😀");
  });
  test("accepts a message with no body streams", () => {
    expect(parseStreams({}).body).toBeUndefined();
  });
});
