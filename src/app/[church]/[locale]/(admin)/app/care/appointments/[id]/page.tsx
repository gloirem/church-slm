import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PrintFonts, SIGNATURE_FONT, TITLE_FONT } from "@/components/ui/print-fonts";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/finance/print-button";
import { archiveInterview, saveInterview } from "@/modules/interviews/actions";
import { interviewNumber, NEXT_STEPS, ORIENTATIONS, readSheet, SHEET_BOXES, type Sheet } from "@/modules/interviews/model";
import { interviewName, loadInterviews } from "@/modules/interviews/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/members/celebrations";

type Props = PageProps<"/[church]/[locale]/app/care/appointments/[id]">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("interviews");
  return { title: t("sheetTitle") };
}

const age = (born: string | null | undefined, today: string) => {
  if (!born) return null;
  const years = Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5, 10) ? 1 : 0);
  return years >= 0 && years < 130 ? years : null;
};

/** The interview sheet ("Fiche d'entretien pastoral") of SLM App v7.5, to fill in, save and print. */
export default async function InterviewSheetPage({ params }: Props) {
  const [{ id }, church, locale, t, formLabels] = await Promise.all([params, getCurrentChurch(), getCurrentLocale(), getTranslations("interviews"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("care.appointments.manage") && !access.can("care.interviews.all")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const rows = (await loadInterviews(access)) ?? [];
  const row = rows.find((item) => item.id === id);
  if (!row) return <NoAccess />;

  const sheet: Sheet = readSheet(row.sheet);
  const { number, previous } = interviewNumber(row, rows);
  const previousSheet = previous ? readSheet(previous.sheet) : null;
  const today = todayIn(church.timeZone);
  const years = age(row.person?.date_of_birth, today);
  const custom = (row.person?.custom_fields ?? {}) as Record<string, string>;
  const date = (value: string) => formatLongDate(value, locale, "UTC");
  const name = interviewName(row);
  const optional = t("optional");
  const branch = access.branches.find((item) => item.id === row.branch_id)?.name;
  const suite = sheet.suite ?? (row.next_followup_on ? ["Nouveau rendez-vous"] : []);

  const info: [string, string | null][] = [
    [t("sheet1.date"), `${date(row.interview_on)}${row.interview_time ? ` · ${row.interview_time.slice(0, 5)}` : ""}`],
    [t("sheet1.person"), name],
    [t("sheet1.phone"), row.person?.phone ?? null],
    [t("sheet1.status"), row.person_id ? t("member") : t("notMember")],
    [t("sheet1.age"), [years !== null ? t("years", { count: years }) : null, custom.etat_civil ?? null].filter(Boolean).join(" · ") || null],
    [t("sheet1.counselor"), row.counselor_name],
    ...(row.topic ? [[t("sheet1.topic"), row.topic] as [string, string]] : []),
    ...(row.status ? [[t("sheet1.followStatus"), row.status] as [string, string]] : []),
  ];

  return (
    <>
      <PrintFonts church={church} />
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/app/care/appointments" className={buttonClasses("secondary")}>
          {t("back")}
        </Link>
        <div className="flex flex-wrap gap-2">
          <PrintButton label={t("print")} />
        </div>
      </div>

      <article className="ui-card mx-auto flex w-full max-w-4xl flex-col gap-6 rounded-[22px] bg-white p-6 md:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-center gap-4 border-b-2 pb-4" style={{ borderColor: "#1d3a5f" }}>
          {church.staff?.logo && <Image src={church.staff.logo} alt="" width={72} height={72} className="size-16 rounded-full object-contain" />}
          <div className="flex flex-col">
            <span className="text-body font-bold tracking-wide text-neutral-900 uppercase">{church.name}</span>
            {branch && <span className="text-body-sm text-neutral-600">{branch}</span>}
          </div>
        </header>
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-[2.6rem] leading-tight text-neutral-900" style={{ fontFamily: TITLE_FONT, fontWeight: 400 }}>
            {t("sheetTitle")}
          </h1>
          {number > 1 && <p className="text-body-sm font-semibold text-neutral-700">{t("nth", { number })}</p>}
          <p className="text-caption text-neutral-600">{t("sheetConfidential")}</p>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="text-h3 font-bold" style={{ color: "#1d3a5f" }}>{t("sections.1")}</h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            {info.map(([label, value]) => (
              <div key={label} className="flex gap-2 border-b border-neutral-200 py-1.5 text-body-sm">
                <dt className="w-40 shrink-0 font-semibold text-neutral-700">{label}</dt>
                <dd className="text-neutral-900">{value || "—"}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl bg-neutral-50 p-4 text-body-sm text-neutral-700">
            {previous ? (
              <div className="flex flex-col gap-1.5">
                <p>
                  <strong>{t("nth", { number })}</strong> · {t("lastVisit", { date: date(previous.interview_on) })}
                  {previous.counselor_name ? ` · ${previous.counselor_name}` : ""}{" "}
                  <Link href={`/app/care/appointments/${previous.id}`} className="font-semibold text-link underline underline-offset-4 print:hidden">
                    {t("seeSheet")}
                  </Link>
                </p>
                {previousSheet?.points && (
                  <p>
                    <span className="font-semibold">{t("previousPoints")}</span> {previousSheet.points}
                  </p>
                )}
              </div>
            ) : (
              <p>{t("first")}</p>
            )}
          </div>
        </section>

        <div className="print:hidden">
          <ActionForm action={saveInterview.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} connected warnOnLeave>
            <div className="flex flex-col gap-6">
              <details className="rounded-xl border border-neutral-200 p-4">
                <summary className="cursor-pointer text-body-sm font-semibold text-neutral-900">{t("editDetails")}</summary>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <Input id="interview_on" name="interview_on" type="date" label={t("fields.date")} defaultValue={row.interview_on} required />
                  <Input id="interview_time" name="interview_time" type="time" label={t("fields.time")} optionalLabel={optional} defaultValue={row.interview_time?.slice(0, 5) ?? ""} />
                  <Input id="counselor_name" name="counselor_name" label={t("fields.counselor")} optionalLabel={optional} defaultValue={row.counselor_name ?? ""} maxLength={120} />
                </div>
              </details>
              <Input id="sheet_lieu" name="sheet_lieu" label={t("box.lieu")} helper={t("box.lieuHelper")} optionalLabel={optional} defaultValue={sheet.lieu ?? ""} maxLength={200} />
              {SHEET_BOXES.map((box) => (
                <div key={box.key} className="flex flex-col gap-2">
                  {box.section && <h2 className="text-h3 font-bold" style={{ color: "#1d3a5f" }}>{t(`sections.${box.section}`)}</h2>}
                  <Textarea id={`sheet_${box.key}`} name={`sheet_${box.key}`} rows={3} label={t(`box.${box.key}`)} optionalLabel={optional} defaultValue={sheet[box.key] ?? (box.key === "deroulement" ? (row.notes ?? "") : "")} maxLength={4000} />
                </div>
              ))}
              <div className="flex flex-col gap-3">
                <h2 className="text-h3 font-bold" style={{ color: "#1d3a5f" }}>{t("sections.6")}</h2>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-body-sm font-semibold text-neutral-800">{t("box.orientation")}</legend>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {ORIENTATIONS.map((value) => (
                      <label key={value} className="flex items-center gap-2 text-body-sm text-neutral-800">
                        <input type="checkbox" name="sheet_orientation" value={value} defaultChecked={sheet.orientation?.includes(value)} className="size-4" />
                        {t(`orientation.${ORIENTATIONS.indexOf(value)}`)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-body-sm font-semibold text-neutral-800">{t("box.suite")}</legend>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {NEXT_STEPS.map((value) => (
                      <label key={value} className="flex items-center gap-2 text-body-sm text-neutral-800">
                        <input type="checkbox" name="sheet_suite" value={value} defaultChecked={suite.includes(value)} className="size-4" />
                        {t(`suite.${NEXT_STEPS.indexOf(value)}`)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Input id="next_followup_on" name="next_followup_on" type="date" label={t("fields.next")} optionalLabel={optional} defaultValue={row.next_followup_on ?? ""} min={row.interview_on} />
                <Textarea id="sheet_points" name="sheet_points" rows={3} label={t("box.points")} optionalLabel={optional} defaultValue={sheet.points ?? ""} maxLength={4000} />
              </div>
              <Textarea id="notes" name="notes" rows={3} label={t("fields.notes")} helper={t("fields.notesHelper")} optionalLabel={optional} defaultValue={row.notes ?? ""} maxLength={8000} />
            </div>
          </ActionForm>
        </div>

        {/* The printed sheet shows what is saved. */}
        <div className="hidden flex-col gap-4 print:flex">
          {sheet.lieu && (
            <p className="text-body-sm">
              <strong>{t("box.lieu")} :</strong> {sheet.lieu}
            </p>
          )}
          {SHEET_BOXES.map((box) => (
            <div key={box.key} className="flex flex-col gap-1 break-inside-avoid">
              {box.section && <h2 className="text-h3 font-bold" style={{ color: "#1d3a5f" }}>{t(`sections.${box.section}`)}</h2>}
              <p className="text-body-sm font-semibold text-neutral-700">{t(`box.${box.key}`)}</p>
              <p className="min-h-12 rounded-lg border border-neutral-300 p-2 text-body-sm whitespace-pre-wrap">{sheet[box.key] ?? (box.key === "deroulement" ? (row.notes ?? "") : "")}</p>
            </div>
          ))}
          <div className="flex flex-col gap-1 break-inside-avoid">
            <h2 className="text-h3 font-bold" style={{ color: "#1d3a5f" }}>{t("sections.6")}</h2>
            <p className="text-body-sm">
              <strong>{t("box.orientation")} :</strong> {ORIENTATIONS.map((value, index) => `${sheet.orientation?.includes(value) ? "☑" : "☐"} ${t(`orientation.${index}`)}`).join("   ")}
            </p>
            <p className="text-body-sm">
              <strong>{t("box.suite")} :</strong> {NEXT_STEPS.map((value, index) => `${suite.includes(value) ? "☑" : "☐"} ${t(`suite.${index}`)}`).join("   ")}
            </p>
            {row.next_followup_on && (
              <p className="text-body-sm">
                <strong>{t("fields.next")} :</strong> {date(row.next_followup_on)}
              </p>
            )}
            <p className="text-body-sm font-semibold text-neutral-700">{t("box.points")}</p>
            <p className="min-h-12 rounded-lg border border-neutral-300 p-2 text-body-sm whitespace-pre-wrap">{sheet.points ?? ""}</p>
          </div>
          <div className="mt-6 flex justify-end break-inside-avoid">
            <div className="flex w-72 flex-col items-center gap-1">
              <span className="text-[2rem] leading-none text-neutral-900" style={{ fontFamily: SIGNATURE_FONT }}>{row.counselor_name ?? ""}</span>
              <span className="w-full border-t border-neutral-500 pt-1 text-center text-caption text-neutral-600">{t("signature")}</span>
            </div>
          </div>
          <p className="border-t border-neutral-300 pt-2 text-center text-caption text-neutral-500">{t("footer")}</p>
        </div>
      </article>

      <div className="mx-auto w-full max-w-4xl print:hidden">
        <ActionForm action={archiveInterview.bind(null, row.id)} labels={formLabels} submitLabel={t("archive")} variant="ghost" confirm={t("archiveConfirm")} connected quiet redirectTo="/app/care/appointments" />
      </div>
    </>
  );
}
