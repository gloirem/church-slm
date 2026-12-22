import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/** Progress as a bar and its number. */
export function ProgressBar({ percent, label, light = false }: { percent: number; label: string; light?: boolean }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={label} className={`h-2 w-full overflow-hidden rounded-full ${light ? "bg-white/25" : "bg-neutral-200"}`}>
      <div className={`h-full rounded-full ${light ? "bg-white" : percent === 100 ? "bg-success" : "bg-brand"}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The band at the top of the student space and of a course, in the church's colour. */
export function StudentBand({ back, kicker, title, children }: { back?: { href: string; label: string }; kicker?: string; title: string; children?: ReactNode }) {
  return (
    <section className="relative isolate flex flex-col gap-4 overflow-hidden rounded-xl bg-brand px-5 py-6 text-white shadow-elev-1 md:px-8 md:py-8">
      <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(120%_140%_at_100%_0%,rgba(255,255,255,.26),transparent_55%),linear-gradient(140deg,transparent_40%,rgba(0,0,0,.34))]" />
      {back && (
        <Link href={back.href} className="flex min-h-11 w-fit items-center text-body-sm font-semibold text-white/90 hover:text-white hover:underline">
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-1">
        {kicker && <p className="text-body-sm font-medium text-white/85">{kicker}</p>}
        <h1 className="text-h1 font-semibold text-balance text-white">{title}</h1>
      </div>
      {children}
    </section>
  );
}
