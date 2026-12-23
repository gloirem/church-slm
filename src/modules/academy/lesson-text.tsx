import type { ReactNode } from "react";
import { parseLesson } from "./model";

const bold = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 ? <strong key={index} className="font-semibold text-neutral-900">{part}</strong> : part));

/** The text of a lesson as a page to read: headings, verses, lists and questions to think about. */
export function LessonText({ text, reflect, remember }: { text: string; reflect: string; remember: string }) {
  return (
    <div className="flex flex-col gap-5 text-[1.0625rem] leading-[1.75] text-neutral-800">
      {parseLesson(text).map((block, index) => {
        if (block.kind === "heading") return <h3 key={index} className="mt-4 text-[1.5rem] leading-tight font-extrabold tracking-[-0.03em] text-neutral-900 first:mt-0">{block.text}</h3>;
        if (block.kind === "verse")
          return (
            <blockquote key={index} className="my-2 border-l-[3px] border-brand pl-6 text-[clamp(1.375rem,2vw,1.625rem)] leading-[1.45] text-neutral-900 italic" style={{ fontFamily: "var(--font-newsreader), Georgia, serif" }}>
              {bold(block.text)}
              {block.ref && <cite className="mt-2 block font-[family-name:var(--font-manrope)] text-body-sm font-bold text-brand not-italic">{block.ref}</cite>}
            </blockquote>
          );
        if (!("items" in block)) return <p key={index}>{bold(block.text)}</p>;
        const list = (
          <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-neutral-500">
            {block.items.map((item, n) => <li key={n}>{bold(item)}</li>)}
          </ul>
        );
        if (block.kind === "list") return <div key={index}>{list}</div>;
        return (
          <section key={index} className="flex flex-col gap-3 rounded-xl bg-neutral-100 px-6 py-6">
            <p className="text-body-lg font-extrabold tracking-tight text-neutral-900">{block.kind === "reflect" ? reflect : remember}</p>
            {list}
          </section>
        );
      })}
    </div>
  );
}
