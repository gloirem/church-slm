/**
 * SLM App v7.5 "Copie de consultation": an HTML file that carries the church's
 * data encrypted with a password (PBKDF2-SHA-256, 250 000 rounds, AES-GCM-256),
 * as 7.5 writes it. Everything here runs in the browser: the password and the
 * decrypted data never pass through anything but the user's own session.
 */

export interface V75Snapshot {
  v: number;
  date: string;
  salt: string;
  iv: string;
  ct: string;
}

export interface V75Data {
  /** Day the copy was made in 7.5, "YYYY-MM-DD". */
  date: string;
  collections: Record<string, Record<string, unknown>[]>;
}

export interface V75Batch {
  collection: string;
  rows: Record<string, unknown>[];
}

/** Records Church OS fills its screens from today; the others are kept for later. */
export const V75_APPLIED = ["branches", "ministeres", "familles", "membres", "consultations"] as const;

/** Never used: SLM's finances come from its "Finances SLM" file (owner's decision, 21 Dec 2026). */
export const V75_NOT_USED = ["finances", "caisses", "fonds", "paiements", "controles"] as const;

const MARKER = "window.SLM_SNAPSHOT=";

export class V75Error extends Error {
  constructor(public readonly reason: "notACopy" | "wrongPassword" | "unreadable") {
    super(reason);
  }
}

/** The encrypted part of the copy, or a "notACopy" error. */
export function extractSnapshot(html: string): V75Snapshot {
  const start = html.indexOf(MARKER);
  if (start < 0) throw new V75Error("notACopy");
  const end = html.indexOf(";</script>", start);
  if (end < 0) throw new V75Error("notACopy");
  try {
    const value = JSON.parse(html.slice(start + MARKER.length, end)) as V75Snapshot;
    if (!value || typeof value.ct !== "string" || typeof value.salt !== "string" || typeof value.iv !== "string") throw new Error();
    return value;
  } catch {
    throw new V75Error("notACopy");
  }
}

const fromBase64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

async function keyFor(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 250_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
}

/** Opens the copy with its password. */
export async function decryptSnapshot(snapshot: V75Snapshot, password: string): Promise<V75Data> {
  let plain: ArrayBuffer;
  try {
    const key = await keyFor(password, fromBase64(snapshot.salt));
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(snapshot.iv) as BufferSource }, key, fromBase64(snapshot.ct) as BufferSource);
  } catch {
    throw new V75Error("wrongPassword");
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as { date?: string; data?: Record<string, unknown> };
    const collections: V75Data["collections"] = {};
    for (const [name, value] of Object.entries(parsed.data ?? {})) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{1,40}$/.test(name)) continue;
      if (Array.isArray(value)) collections[name] = value.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null && !Array.isArray(row));
      else if (value && typeof value === "object") collections[name] = [{ id: name, ...(value as Record<string, unknown>) }];
    }
    return { date: (snapshot.date || parsed.date || "").slice(0, 10), collections };
  } catch {
    throw new V75Error("unreadable");
  }
}

export interface V75Image {
  collection: string;
  sourceId: string;
  dataUrl: string;
}

/**
 * Pictures stored inside 7.5's records (data: addresses) are taken out, to be
 * saved as files; the record keeps a short note in their place.
 */
export function takeOutImages(collection: string, row: Record<string, unknown>, images: V75Image[]): Record<string, unknown> {
  const sourceId = typeof row.id === "string" ? row.id : "";
  const walk = (value: unknown): unknown => {
    if (typeof value === "string" && value.startsWith("data:") && value.length > 2000) {
      if (value.startsWith("data:image/")) images.push({ collection, sourceId, dataUrl: value });
      return `[fichier retiré, ${Math.round(value.length / 1365)} Ko]`;
    }
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, walk(inner)]));
    return value;
  };
  return walk(row) as Record<string, unknown>;
}

/** Batches of at most `maxRows` records and about `maxBytes` of text each. */
export function toBatches(data: V75Data, images: V75Image[], maxRows = 400, maxBytes = 700_000): V75Batch[] {
  const batches: V75Batch[] = [];
  for (const [collection, rows] of Object.entries(data.collections)) {
    let current: Record<string, unknown>[] = [];
    let size = 0;
    for (const raw of rows) {
      const row = takeOutImages(collection, raw, images);
      const bytes = JSON.stringify(row).length;
      if (current.length && (current.length >= maxRows || size + bytes > maxBytes)) {
        batches.push({ collection, rows: current });
        current = [];
        size = 0;
      }
      current.push(row);
      size += bytes;
    }
    if (current.length) batches.push({ collection, rows: current });
  }
  return batches;
}

/** Records per collection, largest first. */
export function countCollections(data: V75Data): { collection: string; count: number }[] {
  return Object.entries(data.collections)
    .map(([collection, rows]) => ({ collection, count: rows.length }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.collection.localeCompare(b.collection));
}
