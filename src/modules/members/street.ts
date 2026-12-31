/** The address in its parts, as on the church's member form: avenue, number, neighbourhood, landmark. No I/O here. */
type Form = Record<string, string>;
export interface Street { avenue: string; numero: string; reference: string }
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
const clean = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/** « Kabinda 904, Joli Site, Kolwezi, derrière le Gouvernorat ». The town alone is not an address. */
export function joinStreet({ avenue, numero, reference, quartier = "", ville = "" }: Partial<Street> & { quartier?: string; ville?: string }): string {
  const [a, n, q, v, r] = [avenue, numero, quartier, ville, reference].map(clean);
  if (!a && !n && !q && !r) return "";
  return [[a, n].filter(Boolean).join(" "), q, v, r].filter(Boolean).join(", ").slice(0, 300);
}

/** Reads the parts of an address written in one line. Nothing is lost: what is not recognised goes to the landmark. */
export function splitStreet(address: string | null | undefined, quartier = "", ville = ""): Street {
  const known = new Set([quartier, ville].map(fold).filter(Boolean));
  const parts = clean(address ?? "").split(",").map(clean).filter((part) => part && !known.has(fold(part)));
  if (parts.length === 0) return { avenue: "", numero: "", reference: "" };
  const [first, ...rest] = parts;
  const match = /^(.*?)\s*\b(?:n[°ºo.]*\s*)?(\d+\s?[a-z]?(?:\s?bis)?)$/i.exec(first!);
  return { avenue: match ? clean(match[1]) : first!, numero: match ? clean(match[2]) : "", reference: rest.join(", ") };
}

/** The parts to show on the form: those kept apart when they still say what the address says, otherwise the address read again. */
export function streetParts(address: string | null | undefined, extra: Record<string, string | undefined>): Street {
  const kept = { avenue: clean(extra.avenue), numero: clean(extra.numero), reference: clean(extra.reference) };
  const [quartier, ville] = [clean(extra.quartier), clean(extra.ville)];
  if (!clean(address ?? "") || fold(joinStreet({ ...kept, quartier, ville })) === fold(address ?? "")) return kept;
  return splitStreet(address, quartier, ville);
}

/** The form with its address written from its parts, when it asks for them. */
export function withStreet(form: Form): Form {
  if (form.cf_avenue === undefined) return form;
  return { ...form, address: joinStreet({ avenue: form.cf_avenue, numero: form.cf_numero, reference: form.cf_reference, quartier: form.cf_quartier, ville: form.cf_ville }) };
}
