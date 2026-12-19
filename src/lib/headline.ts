/**
 * Splits a headline so its closing word can carry the accent colour
 * ("Un lieu pour rencontrer | Dieu"). Punctuation stays attached to the word,
 * including the non-breaking space French puts before `: ; ? !`. A one-word
 * headline is not split.
 */
export function splitHeadline(headline: string): { lead: string; accent: string } {
  const text = headline.trim();
  // Breaking spaces only: "monde\u00a0?" is one word.
  const cut = Math.max(text.lastIndexOf(" "), text.lastIndexOf("\n"));
  if (cut <= 0) return { lead: text, accent: "" };
  return { lead: text.slice(0, cut), accent: text.slice(cut + 1) };
}

/**
 * Separates a quotation from the reference that closes it
 * ("Que votre lumière luise. | Matthieu 5 : 16"). The reference is the last
 * sentence when it carries a number; otherwise the text is returned whole.
 */
export function splitCitation(text: string): { quote: string; reference: string } {
  const match = /^([^]+[.!?»”"])\s+([^.!?]*\d[^.!?]*)$/.exec(text.trim());
  return match ? { quote: match[1], reference: match[2].trim() } : { quote: text.trim(), reference: "" };
}
