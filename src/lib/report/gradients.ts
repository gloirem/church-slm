/** A stop: place in percent, colour, and how solid it is in percent (100 when left out). */
export type Stop = [at: number, color: string, solid?: number];

/**
 * Gradients for a library that only knows plain colours. Each gradient gets a
 * marked colour, never used otherwise; once the file is written, every plain
 * fill of that colour becomes a real PowerPoint gradient, that can be changed.
 */
export function gradients() {
  const marks: { mark: string; xml: string }[] = [];
  return {
    /** `angle` in degrees: 0 goes from left to right, 90 from top to bottom. */
    add(stops: Stop[], angle: number): string {
      const mark = `FE01${(marks.length + 16).toString(16).toUpperCase().padStart(2, "0")}`;
      const list = stops.map(([at, color, solid = 100]) => `<a:gs pos="${at * 1000}"><a:srgbClr val="${color.replace("#", "").toUpperCase()}">${solid < 100 ? `<a:alpha val="${solid * 1000}"/>` : ""}</a:srgbClr></a:gs>`).join("");
      marks.push({ mark, xml: `<a:gradFill rotWithShape="1"><a:gsLst>${list}</a:gsLst><a:lin ang="${angle * 60000}" scaled="0"/></a:gradFill>` });
      return mark;
    },
    fill(xml: string): string {
      return marks.reduce((text, { mark, xml: gradient }) => text.replace(new RegExp(`<a:solidFill>\\s*<a:srgbClr val="${mark}"\\s*(?:/>|>.*?</a:srgbClr>)\\s*</a:solidFill>`, "gs"), gradient), xml);
    },
  };
}
