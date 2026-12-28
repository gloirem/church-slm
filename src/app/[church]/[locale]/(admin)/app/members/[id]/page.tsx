import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { changeMemberStatus, setMemberArchived, transferMember } from "@/modules/members/actions";
import { asksActivity, displayName, INVERSE_KIND, isMemberStatus, isWorkSituation, MEMBER_STATUSES, RELATIONSHIP_KINDS, WORK_KEYS, type RelationshipKind } from "@/modules/members/model";
import { addRelationship, archiveRelationship } from "@/modules/members/family-actions";
import { loadFamily } from "@/modules/members/family-queries";
import { restoreMember, saveBaptism, saveCustomFields } from "@/modules/members/lifecycle-actions";
import { loadBaptism, loadFieldDefinitions } from "@/modules/members/lifecycle-queries";
import { photoLinks, loadMember } from "@/modules/members/queries";
import { InvitePanel } from "@/modules/portal/invite-panel";
import { removeMemberPhoto } from "@/modules/members/photo-actions";
import { loadMissing, loadPersonFiles } from "@/modules/members/people-queries";
import { PersonFiles } from "@/modules/members/person-files";
import { getPhotoLabels } from "@/modules/members/photo-labels";
import { PhotoUpload } from "@/modules/members/photo-upload";
import { loadPortalAccess } from "@/modules/portal/queries";
import { getMemberStatusLabels, MemberStatusChip } from "@/modules/members/ui";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Props = PageProps<"/[church]/[locale]/app/members/[id]">;

/** A member page is never prerendered: it is rendered in full on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members");
  return { title: t("title") };
}

/** One member: record, contact details, status, transfer, history. */
export default async function MemberPage({ params }: Props) {
  const [{ id }, church, locale, t, h, formLabels, statusLabels] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members"),
    getTranslations("households"),
    getFormLabels(),
    getMemberStatusLabels(),
  ]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("list.preview")}</Notice>;

  // "Not there" and "not yours to see" are the same answer.
  const record = await loadMember(access, id);
  if (!record) notFound();
  const { member, person, history } = record;
  const [family, online, baptism, extraFields, photos, photoLabels, files, missing] = await Promise.all([
    loadFamily(access, person.id, person.household_id),
    loadPortalAccess(access, person.id),
    loadBaptism(access, person.id),
    loadFieldDefinitions(access, locale),
    photoLinks(access, [person.photo_path]),
    getPhotoLabels(),
    loadPersonFiles(access, person.id),
    loadMissing(access, member.id, member.member_number),
  ]);
  const photoUrl = person.photo_path ? photos[person.photo_path] : undefined;
  const extraValues = (person.custom_fields && typeof person.custom_fields === "object" && !Array.isArray(person.custom_fields)
    ? person.custom_fields
    : {}) as Record<string, unknown>;
  const extraValue = (key: string) => (typeof extraValues[key] === "string" ? (extraValues[key] as string) : "");
  // Work is asked on the member form itself; the extra-fields panel leaves it out.
  const otherFields = extraFields.filter((field) => !(WORK_KEYS as readonly string[]).includes(field.key));
  const situation = extraValue("situation_pro");
  const kindLabel = (kind: string, own: boolean) => {
    const known = (RELATIONSHIP_KINDS as readonly string[]).includes(kind) ? (kind as RelationshipKind) : "other";
    return h(`kinds.${own ? known : INVERSE_KIND[known]}`);
  };
  const status = isMemberStatus(member.status) ? member.status : "inactive";
  const today = new Date().toISOString().slice(0, 10);
  const date = (value: string | null) => (value ? formatLongDate(value, locale, "UTC") : null);
  const branchName = (branchId: string | null) =>
    access.branches.find((branch) => branch.id === branchId)?.name ?? t("history.unknownBranch");

  const editable = access.branchesFor("persons.edit");
  const canEdit = editable.some((branch) => branch.id === member.branch_id);
  const canArchive = access.branchesFor("persons.archive").some((branch) => branch.id === member.branch_id);
  const targets = editable.filter((branch) => branch.id !== member.branch_id);
  const statusLabel = (value: string | null) => (isMemberStatus(value) ? statusLabels[value] : (value ?? ""));

  const facts: [string, string | null][] = [
    [t("profile.number"), member.member_number],
    [t("profile.branch"), branchName(member.branch_id)],
    [t("profile.joined"), date(member.joined_on)],
    [t("profile.firstVisit"), date(member.first_visit_on)],
    [t("profile.born"), date(person.date_of_birth)],
    [t("profile.married"), date(person.married_on)],
    [t("profile.gender"), person.gender === "female" || person.gender === "male" ? t(`fields.${person.gender}`) : null],
    [t("profile.language"), person.preferred_locale === "fr" || person.preferred_locale === "en" ? t(`fields.${person.preferred_locale}`) : null],
    [t("work.situation"), isWorkSituation(situation) ? t(`work.situations.${situation}`) : situation || null],
    [t("work.profession"), extraValue("profession") || null],
    ...(extraValue("activite") ? [[isWorkSituation(situation) && asksActivity(situation) ? t(`work.activity.${situation as "liberale"}.label`) : t("work.activityShort"), extraValue("activite")] as [string, string]] : []),
  ];
  const contact: [string, string | null, string | null][] = [
    [t("profile.phone"), person.phone, person.phone && `tel:${person.phone.replace(/[^+\d]/g, "")}`],
    [t("profile.email"), person.email, person.email && `mailto:${person.email}`],
    [t("profile.address"), person.address, null],
  ];
  const FACT = "flex flex-col gap-0.5";
  const TERM = "text-body-sm text-neutral-600";
  const VALUE = "text-body font-medium text-neutral-900";
  const MISSING = "text-body text-neutral-600";

  return (
    <>
      <PageHeader
        eyebrow={member.member_number}
        title={displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })}
        actions={
          <>
            <Link href="/app/members" className={buttonClasses("secondary")}>
              {t("profile.back")}
            </Link>
            {canEdit && (
              <Link href={`/app/members/${member.id}/edit`} className={buttonClasses("primary")}>
                <Icon name="edit" className="size-4" />
                {t("profile.edit")}
              </Link>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-5 rounded-[24px] border border-neutral-200 bg-neutral-0 p-4 md:p-5">
        <span className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-soft font-display text-h2 font-bold text-brand">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived private link
            <img src={photoUrl} alt={t("photo.alt")} className="size-full object-cover" />
          ) : (
            `${person.last_name.charAt(0)}${person.first_name.charAt(0)}`.toUpperCase()
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div><MemberStatusChip status={status} label={statusLabels[status]} /></div>
          <p className="text-body-sm text-neutral-600">{photoUrl ? t("photo.has") : t("photo.none")}</p>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          {canEdit && (
            <PhotoUpload
              personId={person.id}
              current={photoUrl ?? null}
              errors={{ ...formLabels.errors, ...formLabels.fields }}
              labels={photoLabels}
            />
          )}
          {canEdit && person.photo_path && <ActionForm action={removeMemberPhoto.bind(null, person.id)} labels={formLabels} submitLabel={t("photo.remove")} confirm={t("photo.removeConfirm")} variant="ghost" connected quiet />}
          <Link href={`/app/members/cards?ids=${member.id}`} className={buttonClasses("secondary")}>
            <Icon name="file" className="size-4" />
            {t("photo.card")}
          </Link>
        </div>
      </div>
      {member.archived_at && <Notice tone="pending">{t("profile.archivedNotice")}</Notice>}

      {missing.length > 0 && (
        <Notice tone="pending">
          {t("incomplete.missing", { list: missing.map((key) => (t.has(`incomplete.details.${key}`) ? t(`incomplete.details.${key}` as "incomplete.details.gender") : key)).join(", ") })}
          {canEdit && <> <Link href={`/app/members/${member.id}/edit`} className="font-semibold underline underline-offset-4">{t("incomplete.fill")}</Link></>}
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("profile.details")}>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {facts.map(([term, value]) => (
              <div key={term} className={FACT}>
                <dt className={TERM}>{term}</dt>
                <dd className={value ? VALUE : MISSING}>{value ?? t("profile.notGiven")}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title={t("profile.contact")}>
          <dl className="grid gap-y-4">
            {contact.map(([term, value, href]) => (
              <div key={term} className={FACT}>
                <dt className={TERM}>{term}</dt>
                <dd className={value ? VALUE : MISSING}>
                  {value && href ? (
                    <a href={href} className="text-link underline underline-offset-4">
                      {value}
                    </a>
                  ) : (
                    (value ?? t("profile.notGiven"))
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      <Panel title={h("family.title")} description={h("family.body")}>
        <dl className="grid gap-y-4">
          <div className={FACT}>
            <dt className={TERM}>{h("family.household")}</dt>
            <dd className={family.household ? VALUE : MISSING}>
              {family.household ? (
                <Link href={`/app/members/households/${family.household.id}`} className="text-link underline underline-offset-4">
                  {family.household.name}
                </Link>
              ) : (
                h("family.noHousehold")
              )}
            </dd>
          </div>
        </dl>
        {family.links.length === 0 ? (
          <p className="mt-4 text-body-sm text-neutral-600">{h("family.none")}</p>
        ) : (
          <ul className="mt-4 flex flex-col divide-y divide-neutral-200">
            {family.links.map((link) => (
              <li key={link.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-1">
                  <p className="text-body font-medium text-neutral-900">
                    {link.name ?? h("family.unknown")} · {kindLabel(link.kind, link.own)}
                  </p>
                  {(link.phone || link.note) && (
                    <p className="text-body-sm text-neutral-600">{[link.phone, link.note].filter(Boolean).join(" · ")}</p>
                  )}
                </div>
                {link.emergency && (
                  <Badge tone="warning" icon="phone">
                    {h("family.emergency")}
                  </Badge>
                )}
                {link.guardian && (
                  <Badge tone="info" icon="check">
                    {h("family.guardian")}
                  </Badge>
                )}
                {canEdit && link.own && (
                  <ActionForm
                    action={archiveRelationship.bind(null, link.id)}
                    labels={formLabels}
                    submitLabel={h("family.archive")}
                    variant="ghost"
                    confirm={h("family.archiveConfirm")}
                    connected
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <details className="mt-4 rounded-md border border-neutral-200 p-4">
            <summary className="cursor-pointer text-body font-semibold text-neutral-900">{h("family.add")}</summary>
            <div className="mt-4">
              <ActionForm action={addRelationship.bind(null, person.id)} labels={formLabels} submitLabel={h("family.submit")} connected resetOnSuccess>
                <Select id="related_person_id" name="related_person_id" label={h("family.who")} defaultValue="">
                  <option value="">{h("family.outside")}</option>
                  {family.housemates.map((mate) => (
                    <option key={mate.id} value={mate.id}>
                      {mate.name}
                    </option>
                  ))}
                </Select>
                <Input id="related_name" name="related_name" label={h("family.outsideName")} optionalLabel={t("fields.optional")} maxLength={160} autoComplete="off" />
                <Input id="related_phone" name="related_phone" type="tel" label={h("family.outsidePhone")} optionalLabel={t("fields.optional")} maxLength={32} autoComplete="off" />
                <Select id="kind" name="kind" label={h("family.kind")} defaultValue="spouse" required>
                  {RELATIONSHIP_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {h(`kinds.${kind}`)}
                    </option>
                  ))}
                </Select>
                <label htmlFor="is_emergency_contact" className="flex min-h-11 items-center gap-3 text-body-sm font-medium text-neutral-900">
                  <input id="is_emergency_contact" name="is_emergency_contact" type="checkbox" className="size-5 shrink-0 accent-(--brand-primary)" />
                  {h("family.isEmergency")}
                </label>
                <label htmlFor="is_authorized_guardian" className="flex min-h-11 items-center gap-3 text-body-sm font-medium text-neutral-900">
                  <input id="is_authorized_guardian" name="is_authorized_guardian" type="checkbox" className="size-5 shrink-0 accent-(--brand-primary)" />
                  {h("family.isGuardian")}
                </label>
                <Input id="relationship_note" name="note" label={h("family.note")} optionalLabel={t("fields.optional")} maxLength={300} />
              </ActionForm>
            </div>
          </details>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("baptism.title")}>
          {baptism ? (
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {(
                [
                  [t("baptism.date"), date(baptism.baptized_on)],
                  [t("baptism.place"), baptism.place],
                  [t("baptism.officiant"), baptism.officiant],
                  [t("baptism.certificate"), baptism.certificate_number],
                  [t("baptism.note"), baptism.note],
                ] as [string, string | null][]
              ).map(([term, value]) => (
                <div key={term} className={FACT}>
                  <dt className={TERM}>{term}</dt>
                  <dd className={value ? VALUE : MISSING}>{value ?? t("profile.notGiven")}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-body-sm text-neutral-600">{t("baptism.none")}</p>
          )}
          {canEdit && (
            <details className="rounded-md border border-neutral-200 p-4">
              <summary className="cursor-pointer text-body font-semibold text-neutral-900">{baptism ? t("baptism.edit") : t("baptism.add")}</summary>
              <div className="mt-4">
                <ActionForm action={saveBaptism.bind(null, person.id)} labels={formLabels} submitLabel={t("baptism.submit")} connected>
                  <Input id="baptized_on" name="baptized_on" type="date" max={today} label={t("baptism.date")} defaultValue={baptism?.baptized_on ?? ""} required />
                  <Input id="baptism_place" name="place" label={t("baptism.place")} optionalLabel={t("fields.optional")} defaultValue={baptism?.place ?? ""} maxLength={160} />
                  <Input id="baptism_officiant" name="officiant" label={t("baptism.officiant")} optionalLabel={t("fields.optional")} defaultValue={baptism?.officiant ?? ""} maxLength={160} />
                  <Input id="baptism_certificate" name="certificate_number" label={t("baptism.certificate")} optionalLabel={t("fields.optional")} defaultValue={baptism?.certificate_number ?? ""} maxLength={60} />
                  <Textarea id="baptism_note" name="note" rows={2} label={t("baptism.note")} optionalLabel={t("fields.optional")} defaultValue={baptism?.note ?? ""} maxLength={300} />
                </ActionForm>
              </div>
            </details>
          )}
        </Panel>

        {otherFields.length > 0 && (
          <Panel title={t("extra.panel")}>
            {canEdit ? (
              <ActionForm action={saveCustomFields.bind(null, person.id)} labels={formLabels} submitLabel={t("extra.save")} connected>
                {otherFields.map((field) =>
                  field.type === "choice" ? (
                    <Select key={field.key} id={`cf_${field.key}`} name={`cf_${field.key}`} label={field.label} optionalLabel={t("fields.optional")} defaultValue={extraValue(field.key)}>
                      <option value="">—</option>
                      {field.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      key={field.key}
                      id={`cf_${field.key}`}
                      name={`cf_${field.key}`}
                      type={field.type === "date" ? "date" : "text"}
                      inputMode={field.type === "number" ? "decimal" : undefined}
                      label={field.label}
                      optionalLabel={t("fields.optional")}
                      defaultValue={extraValue(field.key)}
                      maxLength={300}
                    />
                  ),
                )}
              </ActionForm>
            ) : (
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {otherFields.map((field) => (
                  <div key={field.key} className={FACT}>
                    <dt className={TERM}>{field.label}</dt>
                    <dd className={extraValue(field.key) ? VALUE : MISSING}>{extraValue(field.key) || t("profile.notGiven")}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Panel>
        )}
      </div>

      {canEdit && (
        <Panel title={t("files.title")} description={t("files.body")}>
          <PersonFiles
            personId={person.id}
            files={files.map((file) => ({ id: file.id, name: file.name, detail: [formatLongDate(file.added, locale, church.timeZone), file.by].filter(Boolean).join(" · ") }))}
            labels={{ none: t("files.none"), add: t("files.add"), saving: t("files.saving"), open: t("files.open"), remove: t("files.remove"), removeConfirm: t.raw("files.removeConfirm") as string, failed: t("files.failed"), type: t("files.type"), tooLarge: t("files.tooLarge") }}
          />
        </Panel>
      )}

      {canEdit && (status === "inactive" || status === "moved") && (
        <Panel title={t("restoration.title")} description={t("restoration.body")}>
          <ActionForm action={restoreMember.bind(null, member.id)} labels={formLabels} submitLabel={t("restoration.submit")} connected resetOnSuccess>
            <Input id="restore_reason" name="reason" label={t("profile.reason")} optionalLabel={t("fields.optional")} maxLength={300} />
            <Input id="restore_on" name="effective_on" type="date" max={today} label={t("profile.effectiveOn")} helper={t("profile.effectiveHelper")} optionalLabel={t("fields.optional")} />
          </ActionForm>
        </Panel>
      )}

      <Panel title={t("online.title")} description={t("online.body")}>
        {online.hasLogin ? (
          <div>
            <Badge tone="success" icon="check">
              {t("online.active")}
            </Badge>
          </div>
        ) : !online.canInvite ? (
          <p className="text-body-sm text-neutral-600">{t("online.noneCannotInvite")}</p>
        ) : member.archived_at ? (
          <p className="text-body-sm text-neutral-600">{t("online.archived")}</p>
        ) : (
          <InvitePanel
            personId={person.id}
            defaultEmail={person.email ?? person.phone ?? ""}
            pending={online.pending ? { id: online.pending.id, email: online.pending.email } : null}
            labels={{
              email: t("online.email"),
              emailHelper: t("online.emailHelper"),
              send: t("online.send"),
              sending: t("online.sending"),
              renew: t("online.renew"),
              pending: online.pending
                ? t("online.pending", {
                    email: online.pending.email,
                    date: formatLongDate(online.pending.expiresAt.slice(0, 10), locale, "UTC"),
                  })
                : "",
              revoke: t("online.revoke"),
              revokeConfirm: t("online.revokeConfirm"),
              linkTitle: t("online.linkTitle"),
              linkBody: t("online.linkBody", { email: "{email}" }),
              linkField: t("online.linkField"),
              copy: t("online.copy"),
              copied: t("online.copied"),
              whatsapp: t("online.whatsapp"),
              message: t("online.message"),
              byEmail: t("online.byEmail"),
              emailed: t("online.emailed", { email: "{email}" }),
              emailFailed: t("online.emailFailed"),
              errors: { ...formLabels.errors, ...formLabels.fields },
            }}
          />
        )}
      </Panel>

      {canEdit && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title={t("profile.changeStatus")} description={t("profile.changeStatusBody")}>
            <ActionForm action={changeMemberStatus.bind(null, member.id)} labels={formLabels} submitLabel={t("profile.apply")} connected resetOnSuccess>
              <Select id="status" name="status" label={t("profile.newStatus")} defaultValue="" required>
                <option value="" disabled>
                  —
                </option>
                {MEMBER_STATUSES.filter((value) => value !== status).map((value) => (
                  <option key={value} value={value}>
                    {statusLabels[value]}
                  </option>
                ))}
              </Select>
              <Input id="status_reason" name="reason" label={t("profile.reason")} helper={t("profile.reasonHelper")} optionalLabel={t("fields.optional")} maxLength={300} />
              <Input id="status_on" name="effective_on" type="date" max={today} label={t("profile.effectiveOn")} helper={t("profile.effectiveHelper")} optionalLabel={t("fields.optional")} />
            </ActionForm>
          </Panel>

          {targets.length > 0 && (
            <Panel title={t("profile.transfer")} description={t("profile.transferBody")}>
              <ActionForm
                action={transferMember.bind(null, member.id)}
                labels={formLabels}
                submitLabel={t("profile.transferSubmit")}
                variant="secondary"
                confirm={t("profile.transferConfirm")}
                connected
                resetOnSuccess
              >
                <Select id="branch_id" name="branch_id" label={t("profile.targetBranch")} defaultValue={targets[0].id} required>
                  {targets.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </Select>
                <Input id="transfer_reason" name="reason" label={t("profile.reason")} optionalLabel={t("fields.optional")} maxLength={300} />
                <Input id="transfer_on" name="effective_on" type="date" max={today} label={t("profile.effectiveOn")} helper={t("profile.effectiveHelper")} optionalLabel={t("fields.optional")} />
              </ActionForm>
            </Panel>
          )}
        </div>
      )}

      <Panel title={t("profile.history")} description={t("profile.historyBody")}>
        {history.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("profile.historyEmpty")}</p>
        ) : (
          <ol className="flex flex-col divide-y divide-neutral-200">
            {history.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <p className="text-body font-medium text-neutral-900">
                  {entry.change_type === "registered"
                    ? t("history.registered", { status: statusLabel(entry.to_status) })
                    : entry.change_type === "restoration"
                      ? t("history.restoration")
                      : entry.change_type === "transfer"
                      ? t("history.transfer", { from: branchName(entry.from_branch_id), to: branchName(entry.branch_id) })
                      : t("history.status", { from: statusLabel(entry.from_status), to: statusLabel(entry.to_status) })}
                </p>
                <p className="text-body-sm text-neutral-600">
                  <time dateTime={entry.effective_on}>{t("history.on", { date: formatLongDate(entry.effective_on, locale, "UTC") })}</time>
                  {entry.reason && ` · ${entry.reason}`}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {canArchive && (
        <Panel title={t("profile.manage")} description={member.archived_at ? undefined : t("profile.archiveBody")}>
          <ActionForm
            action={setMemberArchived.bind(null, member.id, !member.archived_at)}
            labels={formLabels}
            submitLabel={member.archived_at ? t("profile.restore") : t("profile.archiveSubmit")}
            variant="secondary"
            confirm={member.archived_at ? undefined : t("profile.archiveConfirm")}
            connected
          />
        </Panel>
      )}
      <DeleteRecord kind="person" id={person.id} allowed={access.can("persons.archive")} redirectTo="/app/members" />
    </>
  );
}
