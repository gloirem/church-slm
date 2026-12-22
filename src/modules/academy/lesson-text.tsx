import type { ReactNode } from "react";
import { parseLesson } from "./model";

const bold = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 ? <strong key={index} className="font-semibold text-neutral-900">{part}</strong> : part));

/** The text of a lesson as a page to read: headings, verses, lists and questions to think about. */
export function LessonText({ text, reflect, remember }: { text: string; reflect: string; remember: string }) {
  return (
    <div className="flex flex-col gap-4 text-[1.0625rem] leading-[1.75] text-neutral-800">
      {parseLesson(text).map((block, index) => {
        if (block.kind === "heading") return <h3 key={index} className="mt-3 text-h3 font-semibold text-neutral-900 first:mt-0">{block.text}</h3>;
        if (block.kind === "verse")
          return (
            <blockquote key={index} className="rounded-md border-l-4 border-brand bg-brand-soft px-4 py-3 text-neutral-900 italic">
              {bold(block.text)}
              {block.ref && <cite className="mt-1 block text-body-sm font-semibold text-brand not-italic">{block.ref}</cite>}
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
          <section key={index} className="flex flex-col gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-4 py-4">
            <p className="text-body font-semibold text-neutral-900">{block.kind === "reflect" ? reflect : remember}</p>
            {list}
          </section>
        );
      })}
    </div>
  );
}
