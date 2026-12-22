import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatMoney as money, type CurrencyCode } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { addCharge, cancelCharge, enrolProgramme, enrolStudent, issueCertificate, recordPayment, reissueCertificate, revokeCertificate, saveStudent } from "./actions";
import { AcademyInvite } from "./client";
import { CURRENCIES, PAYMENT_METHODS, STUDENT_STATUSES } from "./model";
import type { loadStudent } from "./queries";
import { StudentAccess } from "./student-access";
import { accessLabels, inviteLabels, TONE } from "./views-admin";

type Data = NonNullable<Awaited<ReturnType<typeof loadStudent>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];

/** One student's Academy file: details, access, enrolments, money and certificates. */
export async function StudentFile({ data, locale, today, formLabels, can }: { data: Data; locale: Locale; today: string; formLabels: Labels; can: { manage: boolean; finance: boolean; certify: boolean } }) {
  const t = await getTranslations("academy");
  const s = data.student;
  const day = (value: string) => formatDayAndMonth(value, locale);
  const formatMoney = (amount: number, currency: string, at: Locale) => money(amount, currency as CurrencyCode, at);
  const courseName = new Map(data.courses.map((row) => [row.id, `${row.code} · ${row.title}`]));
  const className = new Map(data.classes.map((row) => [row.id, row.title]));
  const programmeName = new Map(data.programmes.map((row) => [row.id, row.title]));
  const certified = new Set(data.certificates.filter((row) => row.status === "valid").map((row) => row.title));
  const inClass = new Set(data.enrolments.filter((row) => !["withdrawn", "declined"].includes(row.status)).map((row) => row.class_id));
  const [invite, link] = await Promise.all([inviteLabels(), accessLabels()]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-body-sm text-neutral-700">
        <Badge tone={TONE[s.status]}>{t(`studentStatus.${s.status}`)}</Badge>
        <Badge tone={s.external ? "info" : "neutral"}>{s.external ? t("students.external") : t("students.member")}</Badge>
        <span>{[s.student_number, s.phone, s.email, s.city].filter(Boolean).join(" · ")}</span>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("students.enrolments")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.enrolments.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/app/academy/classes/${row.class_id}`} className="font-medium text-primary-700">{className.get(row.class_id) ?? courseName.get(row.course_id) ?? "—"}</Link>
                  <Badge tone={TONE[row.status]}>{t(`enrolmentStatus.${row.status}`)}</Badge>
                </div>
                <span className="text-caption text-neutral-600">
                  {[courseName.get(row.course_id), row.enrolled_on ? t("students.since", { date: day(row.enrolled_on) }) : null, row.final_score !== null ? t("students.result", { score: row.final_score, grade: row.final_grade ?? "—" }) : null].filter(Boolean).join(" · ")}
                </span>
                {row.override_note && <span className="text-caption text-neutral-600">{row.override_note}</span>}
                {row.status === "completed" && can.certify && !certified.has(data.courses.find((c) => c.id === row.course_id)?.title ?? "") && (
                  <ActionForm action={issueCertificate.bind(null, row.id, null)} labels={formLabels} submitLabel={t("certificates.issue")} variant="secondary" connected />
                )}
              </li>
            ))}
            {data.enrolments.length === 0 && <li className="py-2 text-neutral-600">{t("students.noEnrolments")}</li>}
          </ul>
          {can.manage && s.status === "active" && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("classes.enrol")}</summary>
              {data.openClasses.filter((row) => !inClass.has(row.id)).map((row) => (
                <ActionForm key={row.id} action={enrolStudent.bind(null, row.id)} labels={formLabels} submitLabel={t("classes.enrolSubmit")} variant="ghost" connected>
                  <input type="hidden" name="student_id" value={s.id} />
                  <p className="text-body-sm">{row.title} <span className="text-caption text-neutral-600">· {courseName.get(row.course_id)}</span></p>
                  <Input id={`so_${row.id}`} name="override" label={t("classes.override")} maxLength={500} />
                </ActionForm>
              ))}
              {data.openClasses.every((row) => inClass.has(row.id)) && <p className="text-body-sm text-neutral-600">{t("students.noOpenClass")}</p>}
            </details>
          )}
          <h3 className="text-body-sm font-semibold text-neutral-900">{t("students.programmes")}</h3>
          <ul className="flex flex-col gap-1 text-body-sm">
            {data.programmeEnrolments.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{programmeName.get(row.programme_id) ?? "—"}</span>
                <span className="flex items-center gap-2">
                  <Badge tone={TONE[row.status]}>{t(`enrolmentStatus.${row.status}`)}</Badge>
                  {row.status === "completed" && can.certify && !certified.has(programmeName.get(row.programme_id) ?? "") && (
                    <ActionForm action={issueCertificate.bind(null, null, row.id)} labels={formLabels} submitLabel={t("certificates.issue")} variant="ghost" connected quiet />
                  )}
                </span>
              </li>
            ))}
            {data.programmeEnrolments.length === 0 && <li className="text-neutral-600">{t("students.noProgramme")}</li>}
          </ul>
          {can.manage && data.programmes.some((p) => p.status === "published" && !data.programmeEnrolments.some((e) => e.programme_id === p.id)) && (
            <ActionForm action={enrolProgramme.bind(null, s.id)} labels={formLabels} submitLabel={t("students.enrolProgramme")} variant="ghost" connected>
              <Select id="sp_prog" name="programme_id" label={t("fields.programme")} defaultValue="">
                <option value="" disabled>—</option>
                {data.programmes.filter((p) => p.status === "published" && !data.programmeEnrolments.some((e) => e.programme_id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </Select>
            </ActionForm>
          )}
        </Panel>

        <Panel title={t("certificates.title")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.certificates.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/me/academy/certificate/${row.id}`} className="font-medium text-primary-700">{row.number}</Link>
                  <Badge tone={TONE[row.status]}>{t(`certificateStatus.${row.status}`)}</Badge>
                </div>
                <span className="text-caption text-neutral-600">{[row.title, t(`certificates.kinds.${row.kind}`), day(row.issued_on)].join(" · ")}</span>
                {row.status_reason && <span className="text-caption text-neutral-600">{row.status_reason}</span>}
                {can.certify && row.status === "valid" && (
                  <details>
                    <summary className="cursor-pointer text-caption text-primary-700">{t("certificates.change")}</summary>
                    <ActionForm action={reissueCertificate.bind(null, row.id)} labels={formLabels} submitLabel={t("certificates.reissue")} variant="secondary" connected>
                      <Input id={`ri_${row.id}`} name="reason" label={t("certificates.reason")} maxLength={500} required />
                    </ActionForm>
                    <ActionForm action={revokeCertificate.bind(null, row.id)} labels={formLabels} submitLabel={t("certificates.revoke")} variant="ghost" connected confirm={t("certificates.revokeConfirm")}>
                      <Input id={`rv_${row.id}`} name="reason" label={t("certificates.reason")} maxLength={500} required />
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
            {data.certificates.length === 0 && <li className="py-2 text-neutral-600">{t("certificates.none")}</li>}
          </ul>
        </Panel>
      </div>

      {can.finance && (
        <Panel title={t("finance.studentTitle")} description={t("finance.studentBody")}>
          {data.balance && Object.keys(data.balance).length > 0 ? (
            <dl className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
              {Object.entries(data.balance).map(([currency, b]) => (
                <div key={currency} className="rounded-md border border-neutral-200 p-3 text-body-sm">
                  <dt className="text-caption text-neutral-600">{t("finance.dueIn", { currency })}</dt>
                  <dd className="text-h4 font-semibold">{formatMoney(b.due, currency, locale)}</dd>
                  <dd className="text-caption text-neutral-600">{t("finance.breakdown", { charged: formatMoney(b.charged, currency, locale), scholarships: formatMoney(b.scholarships, currency, locale), paid: formatMoney(b.paid, currency, locale), pending: formatMoney(b.pending, currency, locale) })}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-body-sm text-neutral-600">{t("finance.nothingDue")}</p>}
          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <div className="flex flex-col gap-2">
              <h3 className="text-body-sm font-semibold">{t("finance.charges")}</h3>
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {data.charges.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className={row.status === "cancelled" ? "text-neutral-500 line-through" : ""}>
                      {row.label} · {row.kind === "scholarship" ? "−" : ""}{formatMoney(Number(row.amount), row.currency, locale)}
                      <span className="block text-caption text-neutral-600">{[row.kind === "scholarship" ? t("finance.scholarship") : t("finance.fee"), row.sponsor, row.reason, row.by_name].filter(Boolean).join(" · ")}</span>
                    </span>
                    {row.status === "active" && <ActionForm action={cancelCharge.bind(null, row.id)} labels={formLabels} submitLabel={t("finance.cancel")} variant="ghost" connected quiet confirm={t("finance.cancelConfirm")} />}
                  </li>
                ))}
                {data.charges.length === 0 && <li className="py-2 text-neutral-600">{t("finance.noCharges")}</li>}
              </ul>
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("finance.addCharge")}</summary>
                <ActionForm action={addCharge.bind(null, s.id)} labels={formLabels} submitLabel={t("add")} variant="secondary" connected resetOnSuccess>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select id="ch_kind" name="kind" label={t("finance.chargeKind")} defaultValue="fee">
                      <option value="fee">{t("finance.fee")}</option>
                      <option value="scholarship">{t("finance.scholarship")}</option>
                    </Select>
                    <Input id="ch_label" name="label" label={t("fields.label")} maxLength={160} required />
                    <Input id="ch_amount" name="amount" inputMode="decimal" label={t("finance.amount")} required />
                    <Select id="ch_cur" name="currency" label={t("finance.currency")} defaultValue="USD">
                      {CURRENCIES.map((value) => <option key={value} value={value}>{value}</option>)}
                    </Select>
                    <Input id="ch_sponsor" name="sponsor" label={t("finance.sponsor")} maxLength={160} />
                    <Input id="ch_reason" name="reason" label={t("finance.reason")} maxLength={500} />
                  </div>
                  <p className="text-caption text-neutral-600">{t("finance.scholarshipNote")}</p>
                </ActionForm>
              </details>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-body-sm font-semibold">{t("finance.payments")}</h3>
              <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                {data.payments.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <Link href={`/me/academy/receipt/${row.id}`} className="font-medium text-primary-700">{row.receipt_number}</Link> · {formatMoney(Number(row.amount), row.currency, locale)}
                      <span className="block text-caption text-neutral-600">{[day(row.received_on), t(`methods.${row.method}`), row.reference, row.received_by_name].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Badge tone={row.fin_status === "validated" ? "success" : row.fin_status === "rejected" ? "danger" : "warning"}>{t(`finStatus.${row.fin_status}`)}</Badge>
                  </li>
                ))}
                {data.payments.length === 0 && <li className="py-2 text-neutral-600">{t("finance.noPayments")}</li>}
              </ul>
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("finance.recordPayment")}</summary>
                <ActionForm action={recordPayment.bind(null, s.id)} labels={formLabels} submitLabel={t("finance.record")} variant="secondary" connected resetOnSuccess>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input id="py_amount" name="amount" inputMode="decimal" label={t("finance.amount")} required />
                    <Select id="py_cur" name="currency" label={t("finance.currency")} defaultValue="USD">
                      {CURRENCIES.map((value) => <option key={value} value={value}>{value}</option>)}
                    </Select>
                    <Input id="py_date" name="received_on" type="date" max={today} defaultValue={today} label={t("finance.receivedOn")} required />
                    <Select id="py_method" name="method" label={t("finance.method")} defaultValue="cash">
                      {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{t(`methods.${value}`)}</option>)}
                    </Select>
                    <Input id="py_ref" name="reference" label={t("finance.reference")} maxLength={120} />
                  </div>
                  <p className="text-caption text-neutral-600">{t("finance.paymentNote")}</p>
                </ActionForm>
              </details>
            </div>
          </div>
        </Panel>
      )}

      {can.manage && (
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("students.details")}>
            <ActionForm action={saveStudent.bind(null, s.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input id="sf_first" name="first_name" label={t("fields.firstName")} defaultValue={s.first_name} maxLength={80} required />
                <Input id="sf_last" name="last_name" label={t("fields.lastName")} defaultValue={s.last_name} maxLength={80} required />
                <Input id="sf_phone" name="phone" type="tel" label={t("fields.phone")} defaultValue={s.phone ?? ""} maxLength={40} />
                <Input id="sf_email" name="email" type="email" label={t("fields.email")} defaultValue={s.email ?? ""} maxLength={200} />
                <Input id="sf_city" name="city" label={t("fields.city")} defaultValue={s.city ?? ""} maxLength={120} />
                <Select id="sf_status" name="status" label={t("fields.status")} defaultValue={s.status}>
                  {STUDENT_STATUSES.map((value) => <option key={value} value={value}>{t(`studentStatus.${value}`)}</option>)}
                </Select>
              </div>
              <Textarea id="sf_note" name="note" label={t("fields.note")} defaultValue={s.note ?? ""} maxLength={1000} rows={2} />
            </ActionForm>
          </Panel>
          <Panel title={t("students.access")} description={s.external ? t("students.accessExternal") : t("students.accessMember")}>
            {s.profile_id && <p className="text-body-sm text-success-ink">{t("students.hasLogin")}</p>}
            {(s.external || !s.profile_id) && <StudentAccess studentId={s.id} uid={s.id} phone={s.phone} hasLogin={Boolean(s.profile_id)} labels={link} />}
            {s.external && !s.profile_id && (
              <details>
                <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("accessLink.byEmail")}</summary>
                <AcademyInvite kind="student" id={s.id} defaultEmail={s.email ?? ""} pendingEmail={s.invite_phone ? null : s.invite_email} labels={invite} />
              </details>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
