import { describe, expect, it } from "vitest";
import { countCollections, decryptSnapshot, extractSnapshot, toBatches, V75Error, type V75Image } from "./v75";

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Makes a copy exactly as SLM App v7.5 does (snapExport). */
async function makeCopy(data: Record<string, unknown>, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 250_000, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify({ date: "2026-12-21T10:00:00Z", data }))));
  const blob = { v: 1, date: "2026-12-21", salt: toBase64(salt), iv: toBase64(iv), ct: toBase64(ct) };
  return `<!doctype html><html><head><title>Salt &amp; Light Ministries — Copie de consultation</title></head><body><script>window.SLM_SNAPSHOT=${JSON.stringify(blob)};</script>\n<script>function snapBoot(){}</script></body></html>`;
}

const sample = {
  membres: [
    { id: "m1", nom: "Kalala", prenom: "Josué", annexes: [{ id: "img-1", url: `data:image/jpeg;base64,${"A".repeat(5000)}` }] },
    { id: "m2", nom: "Kalala", prenom: "Ruth" },
  ],
  branches: [{ id: "b1", nom: "Sel & Lumière - Siège" }],
  config: { nom: "Salt & Light Ministries", pasteurs: ["Pasteur A"] },
  vide: [],
};

describe("the 7.5 copy", () => {
  it("opens with the right password and lists what it holds", async () => {
    const html = await makeCopy(sample, "mot-de-passe-1");
    const data = await decryptSnapshot(extractSnapshot(html), "mot-de-passe-1");
    expect(data.date).toBe("2026-12-21");
    expect(countCollections(data)).toEqual([
      { collection: "membres", count: 2 },
      { collection: "branches", count: 1 },
      { collection: "config", count: 1 },
    ]);
    expect(data.collections.config[0]).toMatchObject({ id: "config", nom: "Salt & Light Ministries" });
  }, 20_000);

  it("refuses a wrong password", async () => {
    const html = await makeCopy(sample, "mot-de-passe-1");
    await expect(decryptSnapshot(extractSnapshot(html), "autre")).rejects.toEqual(new V75Error("wrongPassword"));
  }, 20_000);

  it("refuses a file that is not a copy", () => {
    expect(() => extractSnapshot("<html><body>Bonjour</body></html>")).toThrow(V75Error);
    expect(() => extractSnapshot("<script>window.SLM_SNAPSHOT={oops;</script>")).toThrow(V75Error);
  });

  it("takes pictures out of the records and keeps a note in their place", async () => {
    const html = await makeCopy(sample, "mot-de-passe-1");
    const data = await decryptSnapshot(extractSnapshot(html), "mot-de-passe-1");
    const images: V75Image[] = [];
    const batches = toBatches(data, images);
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({ collection: "membres", sourceId: "m1" });
    const josue = batches.find((batch) => batch.collection === "membres")!.rows[0] as { annexes: { url: string }[] };
    expect(josue.annexes[0].url).toMatch(/^\[fichier retiré, \d+ Ko\]$/);
  }, 20_000);

  it("cuts large collections into batches", () => {
    const rows = Array.from({ length: 950 }, (_, i) => ({ id: `m${i}`, nom: "X" }));
    const batches = toBatches({ date: "2026-12-21", collections: { membres: rows } }, [], 400);
    expect(batches.map((batch) => batch.rows.length)).toEqual([400, 400, 150]);
  });
});
