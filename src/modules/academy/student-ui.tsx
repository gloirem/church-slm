import Image from "next/image";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { Church } from "@/lib/tenant/types";

/** Pictures of a course, if the church has any: its cover, and one per module. */
export function courseArt(church: Church, code: string | null | undefined) {
  const art = code ? church.academyArt?.courses[code] : undefined;
  return { cover: art?.cover ?? null, module: (index: number) => art?.modules?.[index] ?? null };
}

/** "Séance 1 · La repentance" gives the number and the name apart, for the lists that show the number large. */
export function moduleParts(title: string): { number: string | null; name: string } {
  const found = /^\p{L}+\s+(\d+)\s*[·:.–-]\s*(.+)$/u.exec(title);
  return found ? { number: found[1], name: found[2] } : { number: null, name: title };
}

/** Progress as a bar and its number. */
export function ProgressBar({ percent, label, light = false }: { percent: number; label: string; light?: boolean }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label} className={`h-1.5 w-full overflow-hidden rounded-full ${light ? "bg-white/20" : "bg-neutral-200"}`}>
      <div className={`h-full rounded-full ${light ? "bg-white" : "bg-brand"}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The dark band at the top of the student space and of a course; its picture melts into the colour. */
export function StudentBand({ back, kicker, title, image, portrait = false, children }: { back?: { href: string; label: string }; kicker?: string; title: string; image?: string | null; portrait?: boolean; children?: ReactNode }) {
  return (
    <section className={`student-band ${portrait ? "student-band--portrait" : ""}`}>
      {image && (
        <div className="student-band__image" aria-hidden="true">
          <Image src={image} alt="" fill priority sizes={portrait ? "(max-width: 48rem) 100vw, 34rem" : "70vw"} />
        </div>
      )}
      <div className="student-wide">
        <div className="student-band__text">
          {back && (
            <Link href={back.href} className="flex min-h-11 w-fit items-center text-body-sm font-semibold text-white/75 hover:text-white">
              ← {back.label}
            </Link>
          )}
          {kicker && <p className="text-body-sm font-semibold text-white/75">{kicker}</p>}
          <h1>{title}</h1>
          {children}
        </div>
      </div>
    </section>
  );
}

/** Done, or not yet. */
export function LessonDot({ done, current = false }: { done: boolean; current?: boolean }) {
  return (
    <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-caption font-bold ${done ? "border-neutral-900 bg-neutral-900 text-white" : current ? "border-brand" : "border-neutral-300"}`}>
      {done ? "✓" : ""}
    </span>
  );
}
