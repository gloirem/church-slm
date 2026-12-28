import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Badge, type Tone } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { type Celebration, type CelebrationKind, daysUntil, messageKey, wishContacts } from "./celebrations";
import { getWhatsappLabels } from "./whatsapp-labels";
import { WishButton } from "./wish-button";

const TONES: Record<CelebrationKind, Tone> = { birthday: "danger", wedding: "brand", baptism: "info" };

/**
 * One line per celebration: the date, who, what and how many years, a button
 * that opens WhatsApp with a ready message (sent only by the person, from
 * their own phone) and a link to the member's record.
 */
export async function CelebrationList({ rows, today, locale, church, compact = false }: { rows: Celebration[]; today: string; locale: string; church: string; compact?: boolean }) {
  const t = await getTranslations("members.celebrations");
  const dayNumber = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });

  const whatsapp = await getWhatsappLabels();

  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {rows.map((row) => {
        const date = new Date(`${row.occurs_on}T00:00:00Z`);
        const diff = daysUntil(row.occurs_on, today);
        const key = messageKey(row);
        const name = row.kind === "wedding" && row.partner_name ? t("couple", { first: row.first_name, last: row.last_name, partner: row.partner_name }) : `${row.first_name} ${row.last_name}`;
        const couple = row.partner_name ? t("both", { first: row.first_name, partner: row.partner_name.split(" ")[0] ?? "" }) : row.first_name;
        const message = t(`messages.${key}`, { first: key === "wedding" ? couple : row.first_name, church, years: row.years });
        const when = diff === 0 ? t("today") : diff === 1 ? t("tomorrow") : t("inDays", { count: diff });
        return (
          <li key={`${row.kind}-${row.person_id}`} className={`flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0 ${diff === 0 ? "font-medium" : ""}`}>
            <span
              aria-hidden="true"
              className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl leading-none ${diff === 0 ? "text-white" : "bg-neutral-100 text-neutral-800"}`}
              style={diff === 0 ? { background: "var(--button-fill)" } : undefined}
            >
              <span className="text-h3 font-bold">{dayNumber.format(date)}</span>
              <span className="text-caption uppercase">{month.format(date).replace(".", "")}</span>
            </span>
            <span className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
              <span className="truncate text-body font-semibold text-neutral-900">{name}</span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-neutral-600">
                <Badge tone={TONES[row.kind]}>{key === "child" ? t("kinds.child") : t(`kinds.${row.kind}`)}</Badge>
                <span>
                  {when} · {weekday.format(date)}
                </span>
                <span>· {row.kind === "birthday" ? t("age", { count: row.years }) : t("yearsOf", { count: row.years })}</span>
                {row.sent_on && <Badge tone="success" icon="check">{t("sentOn", { date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${row.sent_on}T00:00:00Z`)) })}</Badge>}
              </span>
            </span>
            <span className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
              <WishButton
                key={row.sent_on ?? ""}
                personId={row.person_id}
                kind={row.kind}
                occursOn={row.occurs_on}
                sent={Boolean(row.sent_on)}
                today={diff === 0}
                title={t(`dialog.${row.kind}`, { name })}
                body={t("dialog.body", { date: new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(date), when })}
                contacts={wishContacts(row)}
                message={message}
                labels={{ prepare: diff === 0 ? t("wish") : t("prepare"), close: t("dialog.close"), markSent: t("dialog.markSent"), unmark: t("dialog.unmark"), ...whatsapp }}
              />
              {!compact && row.member_id && (
                <Link href={`/app/members/${row.member_id}`} className={buttonClasses("ghost")}>
                  {t("record")}
                </Link>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
