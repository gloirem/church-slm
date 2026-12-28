import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import type { CardData } from "@/modules/members/card-draw";
import { CardSheet } from "@/modules/members/card-sheet";
import { MONTH_NAMES } from "@/modules/members/month-names";
import { isMemberStatus } from "@/modules/members/model";
import { extractionHref } from "@/modules/members/people";
import { renewCard } from "@/modules/members/people-actions";
import { loadPeople } from "@/modules/members/people-queries";
import { removeMemberPhoto } from "@/modules/members/photo-actions";
import { getPhotoLabels } from "@/modules/members/photo-labels";
import { PhotoUpload } from "@/modules/members/photo-upload";
import { photoLinks } from "@/modules/members/queries";
import { getMemberStatusLabels } from "@/modules/members/ui";

export const instant = false;

type Props = PageProps<"/[church]/[locale]/app/members/cards">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.cards");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PER_SHEET = 30;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * Membership cards of the church's own file: front and back, filled in from
 * the record. One card with its photo tools, or the sheets of everybody who
 * has a photo. The QR code says who the member is, as short as it can be so that a phone reads it on a printed card.
 */
export default async function MemberCardsPage({ searchParams }: Props) {
  const [params, church, locale, t, m, formLabels, statusLabels] = await Promise.all([
    searchParams,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("members.cards"),
    getTranslations("members"),
    getFormLabels(),
    getMemberStatusLabels(),
  ]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected || !access.supabase || !access.organizationId) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();

  const ids = first(params.ids).split(",").filter((id) => UUID.test(id)).slice(0, 60);
  const branch = UUID.test(first(params.branch)) ? first(params.branch) : "";
  const status = ["active", "inactive", "candidate"].includes(first(params.status)) ? first(params.status) : "active";
  const people = await loadPeople(access);
  if (!people) return <Notice tone="error">{m("list.failedBody")}</Notice>;
  const chosen = people.filter((person) => person.member && (ids.length > 0 ? ids.includes(person.member) : person.state === status && (!branch || person.branchId === branch)));
  const single = ids.length === 1 ? chosen[0] : undefined;
  const withPhoto = chosen.filter((person) => person.photo);
  const printable = single ? [single] : withPhoto;
  const sheets = Math.max(1, Math.ceil(printable.length / PER_SHEET));
  const sheet = Math.min(sheets, Math.max(1, Number(first(params.sheet)) || 1));
  const shown = printable.slice((sheet - 1) * PER_SHEET, sheet * PER_SHEET);

  const { data: photoRows } = shown.length ? await access.supabase.from("persons").select("id, photo_path").in("id", shown.map((person) => person.id)) : { data: [] };
  const paths = new Map((photoRows ?? []).map((row) => [row.id, row.photo_path]));
  const photos = await photoLinks(access, [...paths.values()]);
  const photoOf = (id: string) => photos[paths.get(id) ?? ""] ?? null;

  const strip = church.letterhead?.stripBranchPrefix;
  const months = MONTH_NAMES[locale === "fr" ? "fr" : "en"];
  const until = (date: string | null) => (date ? `${date.slice(5, 7)}/${date.slice(0, 4)}` : `12/${new Date().getFullYear() + 1}`);
  const cards: CardData[] = shown.map((person) => {
    const place = strip && person.branch.startsWith(strip) ? person.branch.slice(strip.length) : person.branch;
    const name = [person.last, person.other, person.first].filter(Boolean).join(" ");
    const state = isMemberStatus(person.state) ? statusLabels[person.state] : person.state;
    const job = person.fields.fonction;
    return {
      id: person.id,
      name,
      last: person.last,
      names: [person.first, person.other].filter(Boolean).join(" "),
      number: person.number ?? "",
      since: person.joined ? `${months[Number(person.joined.slice(5, 7)) - 1]} ${person.joined.slice(0, 4)}` : "—",
      department: person.departments[0]?.name ?? (typeof job === "string" && job ? job : "—"),
      valid: until(person.card),
      photo: photoOf(person.id),
      code: [`${church.name} · ${t("cardTitle")}`, `${t("number")} ${person.number}`, name, t("code.church", { church: place }), t("code.status", { status: state }), t("validUntil", { date: until(person.card) })].join("\n"),
    };
  });
  const own = church.memberCard;
  const canEdit = single ? access.branchesFor("persons.edit").some((row) => row.id === single.branchId) : false;
  const sheetHref = (number: number) => `/app/members/cards?${new URLSearchParams({ ...(ids.length ? { ids: ids.join(",") } : { branch, status }), sheet: String(number) })}`;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={single ? t("oneTitle", { name: cards[0]?.name ?? "" }) : t("title")}
          description={single ? t("oneBody") : t("description")}
          actions={<Link href={single ? `/app/members/${single.member}` : "/app/members"} className={buttonClasses("secondary")}>{single ? t("backToRecord") : t("back")}</Link>}
        />
      </div>
      {ids.length === 0 && (
        <Card className="p-4 md:p-6 print:hidden">
          <form method="get" className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto]">
            <Select id="branch" name="branch" label={t("branch")} defaultValue={branch}>
              <option value="">{t("allBranches")}</option>
              {access.branches.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </Select>
            <Select id="status" name="status" label={t("status")} defaultValue={status}>
              <option value="active">{t("statuses.active")}</option>
              <option value="inactive">{t("statuses.inactive")}</option>
              <option value="candidate">{t("statuses.candidate")}</option>
            </Select>
            <button type="submit" className={buttonClasses("primary")}>{t("prepare")}</button>
          </form>
        </Card>
      )}

      {single && canEdit && (
        <div className="print:hidden">
          <Panel>
            {!single.photo && <Notice tone="info">{t("needsPhoto")}</Notice>}
            <div className="flex flex-wrap items-start gap-3">
              <PhotoUpload personId={single.id} current={photoOf(single.id)} errors={{ ...formLabels.errors, ...formLabels.fields }} labels={await getPhotoLabels()} />
              <ActionForm action={renewCard.bind(null, single.member!)} labels={formLabels} submitLabel={t("renew", { date: until(null) })} variant="secondary" connected quiet />
              {single.photo && <ActionForm action={removeMemberPhoto.bind(null, single.id)} labels={formLabels} submitLabel={m("photo.remove")} confirm={m("photo.removeConfirm")} variant="ghost" connected quiet />}
            </div>
          </Panel>
        </div>
      )}

      {chosen.length === 0 ? (
        <EmptyState title={t("none")} description={t("noneBody")} />
      ) : (
        <>
          {!single && (
            <p className="text-body-sm text-neutral-700 print:hidden" role="status">
              {t("count", { count: withPhoto.length })}
              {chosen.length > withPhoto.length && <> · <Link href={extractionHref({ base: [{ f: "card", op: "is", v: "noPhoto" }, { f: "state", op: "is", v: status }], groups: [] })} className="font-medium text-link underline underline-offset-4">{t("withoutPhoto", { count: chosen.length - withPhoto.length })}</Link></>}
            </p>
          )}
          {cards.length === 0 ? (
            <EmptyState title={t("noPhotos")} description={t("noPhotosBody")} />
          ) : (
            <CardSheet
              cards={cards}
              ready={single ? single.photo : true}
              design={{
                title: own?.title ?? church.name,
                subtitle: own?.subtitle ?? "",
                logo: church.staff?.logo ?? null,
                dark: own?.dark ?? "#14284a",
                gold: own?.accent ?? "#c9a24a",
                verse: own?.verse ? own.verse[locale === "fr" ? "fr" : "en"].text : "",
                verseReference: own?.verse ? own.verse[locale === "fr" ? "fr" : "en"].reference : "",
                contact: own?.contact ?? [],
                signatory: own?.signatory[locale === "fr" ? "fr" : "en"] ?? "",
              }}
              words={{ card: t("words.card"), member: t("words.member"), number: t("words.number"), since: t("words.since"), department: t("words.department"), valid: t("words.valid"), check: t("words.check"), checkLines: [t("words.check1"), t("words.check2"), t("words.check3")] }}
              labels={{ preparing: t("preparing"), failed: t("failed"), print: t("print"), download: t("download"), front: t("front"), back: t("reverse") }}
            />
          )}
          {sheets > 1 && (
            <nav aria-label={t("sheets")} className="flex flex-wrap gap-2 print:hidden">
              {Array.from({ length: sheets }, (_, index) => index + 1).map((number) => (
                <Link key={number} href={sheetHref(number)} aria-current={number === sheet ? "page" : undefined} className={buttonClasses(number === sheet ? "primary" : "secondary", "min-w-11 px-3")}>{t("sheet", { number })}</Link>
              ))}
            </nav>
          )}
        </>
      )}
    </>
  );
}
