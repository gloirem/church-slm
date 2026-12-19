import { describe, expect, it } from "vitest";
import { markdownExcerpt, renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("renders the formatting editors are told about", () => {
    const html = renderMarkdown("## Titre\n\nUn **mot** et *un autre*.\n\n- un\n- deux\n\n> citation");
    expect(html).toContain("<h3>Titre</h3>");
    expect(html).toContain("<strong>mot</strong>");
    expect(html).toContain("<em>un autre</em>");
    expect(html).toContain("<li>un</li>");
    expect(html).toContain("<blockquote>");
  });

  it("shifts headings down so the page keeps a single h1", () => {
    expect(renderMarkdown("# A")).toBe("<h2>A</h2>");
    expect(renderMarkdown("###### F")).toBe("<h6>F</h6>");
  });

  it("escapes raw HTML instead of passing it through", () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n<iframe src="https://evil.example"></iframe>');
    expect(html).not.toMatch(/<script|<img|<iframe/i);
    expect(html).toContain("&lt;script&gt;");
  });

  it("removes dangerous link and image protocols", () => {
    const html = renderMarkdown("[a](javascript:alert(1)) [b](data:text/html;base64,AAAA) ![c](javascript:alert(2)) [d](vbscript:x)");
    expect(html).not.toMatch(/javascript:|vbscript:|data:text/i);
    expect(html).toContain('<a href="">a</a>');
  });

  it("does not let attribute text break out of a link", () => {
    const html = renderMarkdown('[x](https://example.org/"onmouseover="alert(1))');
    expect(html).not.toMatch(/"onmouseover="/);
  });

  it("opens external links safely and leaves site links alone", () => {
    expect(renderMarkdown("[site](https://example.org)")).toContain(
      '<a href="https://example.org" target="_blank" rel="noopener noreferrer nofollow">',
    );
    expect(renderMarkdown("[page](/visit)")).toContain('<a href="/visit">');
  });

  it("lazy-loads images and returns an empty string for empty input", () => {
    expect(renderMarkdown("![alt](https://example.org/a.jpg)")).toContain('<img loading="lazy" decoding="async" src=');
    expect(renderMarkdown("  \n ")).toBe("");
    expect(renderMarkdown(null)).toBe("");
  });
});

describe("markdownExcerpt", () => {
  it("returns plain text without Markdown marks", () => {
    expect(markdownExcerpt("## Titre\n\nUn **mot** et [un lien](https://example.org).")).toBe("Titre Un mot et un lien.");
  });

  it("cuts on a word boundary with an ellipsis", () => {
    const excerpt = markdownExcerpt("mot ".repeat(100), 50)!;
    expect(excerpt.length).toBeLessThanOrEqual(50);
    expect(excerpt.endsWith("mot…")).toBe(true);
  });

  it("returns null when there is nothing to show", () => {
    expect(markdownExcerpt("")).toBeNull();
    expect(markdownExcerpt("![image](https://example.org/a.jpg)")).toBeNull();
  });
});
