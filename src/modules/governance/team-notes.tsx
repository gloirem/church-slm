import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { formatShortDate } from "@/lib/format";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { loadNotesTo } from "./direction-queries";

/** The leadership's latest notes, on the page of the team they are written to. */
export async function TeamNotes({ access, team, locale, timeZone }: { access: MembersAccess; team: "finance" | "social"; locale: Locale; timeZone: string }) {
  const [t, notes] = await Promise.all([getTranslations("direction"), loadNotesTo(access, team)]);
  if (notes.length === 0) return null;
  return (
    <Panel title={t("notes.forTeam")}>
      <ul className="flex flex-col divide-y divide-neutral-200">
        {notes.map((note) => (
          <li key={note.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
            <p className="text-body-sm whitespace-pre-line text-neutral-900">{note.body}</p>
            <p className="text-caption text-neutral-600">{note.author ?? t("notes.leadership")} · {formatShortDate(note.created_at, locale, timeZone)}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
