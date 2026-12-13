/**
 * Wandomize share links — the lists travel inside the link itself.
 *
 *   https://wandomize.me/#l=<base64url(deflate(JSON))>
 *
 * Browsers never send the part after "#" to a server, so no server (and no
 * visit counter) sees the lists. There is no database: a link is a snapshot.
 *
 * Decoded data comes from a stranger, so `decodeLists` caps every size and
 * returns only plain strings. The view must still escape them.
 */

export const HASH_PREFIX = "#l=";

const FORMAT_VERSION = 1;
const MAX_ENCODED_CHARS = 100_000;
const MAX_DECODED_BYTES = 500_000;
const MAX_LISTS = 30;
const MAX_ITEMS = 2000;
const MAX_NAME_CHARS = 100;
const MAX_ITEM_CHARS = 300;

const toBase64Url = (bytes) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (text) => {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
};

// Run bytes through a (de)compression stream, refusing to grow past `limit`
// so a tiny malicious link cannot inflate into a huge payload.
const pipeBytes = async (bytes, transform, limit = Infinity) => {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error("Shared data is too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
};

const cleanText = (value, maxChars) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, maxChars)
    : "";

/** Encode `[{ name, items: string[] }]` to the text that follows "#l=". */
export const encodeLists = async (lists) => {
  const payload = {
    v: FORMAT_VERSION,
    l: lists.map((l) => [l.name, l.items]),
  };
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const packed = await pipeBytes(json, new CompressionStream("deflate-raw"));
  return toBase64Url(packed);
};

/**
 * Decode the text that follows "#l=" to `[{ name, items: string[] }]`.
 * Throws on anything malformed, oversized or of an unknown version.
 */
export const decodeLists = async (encoded) => {
  if (typeof encoded !== "string" || encoded.length === 0) {
    throw new Error("Empty share link");
  }
  if (encoded.length > MAX_ENCODED_CHARS) {
    throw new Error("Share link is too long");
  }
  const json = await pipeBytes(
    fromBase64Url(encoded),
    new DecompressionStream("deflate-raw"),
    MAX_DECODED_BYTES
  );
  const payload = JSON.parse(new TextDecoder().decode(json));
  if (payload?.v !== FORMAT_VERSION || !Array.isArray(payload.l)) {
    throw new Error("Unknown share link format");
  }

  const lists = payload.l
    .slice(0, MAX_LISTS)
    .filter((entry) => Array.isArray(entry) && Array.isArray(entry[1]))
    .map(([name, items]) => ({
      name: cleanText(name, MAX_NAME_CHARS) || "Shared list",
      items: items
        .slice(0, MAX_ITEMS)
        // Commas would split the item again once it is stored.
        .map((item) => cleanText(item, MAX_ITEM_CHARS).replace(/,/g, " "))
        .map((item) => item.replace(/\s+/g, " ").trim())
        .filter(Boolean),
    }));

  if (lists.length === 0) throw new Error("Share link holds no lists");
  return lists;
};
