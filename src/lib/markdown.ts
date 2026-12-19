import { micromark } from "micromark";

/**
 * Renders editor Markdown to HTML on the server.
 *
 * micromark escapes raw HTML and drops unsafe link protocols by default
 * (`allowDangerousHtml` and `allowDangerousProtocol` stay off), so its output
 * contains only the tags CommonMark defines. Two fixed rewrites follow:
 * headings are shifted down one level (the page owns the `<h1>`) and links
 * that leave the site open safely in a new tab.
 */
export function renderMarkdown(markdown: string | null | undefined): string {
  if (!markdown?.trim()) return "";
  return micromark(markdown)
    .replace(/<(\/?)h([1-6])>/g, (_, slash: string, level: string) => `<${slash}h${Math.min(Number(level) + 1, 6)}>`)
    .replace(/<a href="(https?:\/\/[^"]*)"/g, '<a href="$1" target="_blank" rel="noopener noreferrer nofollow"')
    .replace(/<img /g, '<img loading="lazy" decoding="async" ');
}

/** First paragraph as plain text, for descriptions and previews. */
export function markdownExcerpt(markdown: string | null | undefined, maxLength = 160): string | null {
  if (!markdown?.trim()) return null;
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), maxLength / 2)).trimEnd()}…`;
}
