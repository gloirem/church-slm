import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { NoAccess } from "@/modules/cms/ui";
import { PrintButton } from "@/modules/governance/client";
import { getMembersAccess } from "@/modules/members/access";
import { isoDate } from "@/modules/members/model";
import { photoLinks } from "@/modules/members/queries";
import { requestOrigin } from "@/modules/website/site-files";

export const instant = false;

type Props = PageProps<"/[church]/[locale]/app/members/cards">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members.cards");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

interface CardRow {
  memberId: string;
  number: string;
  firstName: string;
  lastName: string;
  otherNames: string | null;
  branchName: string;
  photoPath: string | null;
}

/**
 * Membership cards, as asked by the owner: photo, name, member number, local
 * church, validity date and a QR code; one card or a whole sheet to print.
 * The QR code opens the member's record for the church office (sign-in needed).
 */
export default async function MemberCardsPage({ searchParams }: Props) {
  const [params, church, locale, t] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("members.cards")]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("persons.view")) return <NoAccess />;
  if (!access.connected || !access.supabase || !access.organizationId) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();

  const ids = first(params.ids).split(",").filter((id) => UUID.test(id)).slice(0, 60);
  const branch = UUID.test(first(params.branch)) ? first(params.branch) : "";
  const status = ["active", "inactive", "candidate"].includes(first(params.status)) ? first(params.status) : "active";
  const nextYearEnd = `${new Date().getFullYear() + 1}-12-31`;
  const valid = isoDate(first(params.valid)) ?? nextYearEnd;
  const show = ids.length > 0 || first(params.show) === "1";

  let rows: CardRow[] = [];
  if (show) {
    if (ids.length > 0) {
      const { data } = await access.supabase
        .from("members")
        .select("id, member_number, branches(name), persons(first_name, last_name, other_names, photo_path)")
        .in("id", ids);
      rows = (data ?? []).map((row) => {
        const person = (Array.isArray(row.persons) ? row.persons[0] : row.persons) as { first_name: string; last_name: string; other_names: string | null; photo_path: string | null } | null;
        const branchRow = (Array.isArray(row.branches) ? row.branches[0] : row.branches) as { name: string } | null;
        return { memberId: row.id, number: row.member_number, firstName: person?.first_name ?? "", lastName: person?.last_name ?? "", otherNames: person?.other_names ?? null, branchName: branchRow?.name ?? "", photoPath: person?.photo_path ?? null };
      });
    } else {
      const { data } = await access.supabase.rpc("member_directory", {
        p_organization_id: access.organizationId,
        p_branch_id: branch || undefined,
        p_status: status,
        p_limit: 500,
      });
      rows = (data ?? []).map((row) => ({ memberId: row.member_id, number: row.member_number, firstName: row.first_name, lastName: row.last_name, otherNames: row.other_names, branchName: row.branch_name, photoPath: row.photo_path }));
    }
  }
  const strip = church.letterhead?.stripBranchPrefix;
  const branchLabel = (name: string) => (strip && name.startsWith(strip) ? name.slice(strip.length) : name);
  const photos = await photoLinks(access, rows.map((row) => row.photoPath));
  const origin = requestOrigin(church, (await headers()).get("host"));
  const codes = new Map(
    await Promise.all(rows.map(async (row) => [row.memberId, await QRCode.toString(`${origin}${localizePath(locale, `/app/members/${row.memberId}`)}`, { type: "svg", margin: 0, width: 120 })] as const)),
  );
  const validLabel = formatShortDate(valid, locale, "UTC");
  const logo = church.staff?.logo;
  const withoutPhoto = rows.filter((row) => !row.photoPath).length;

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/members" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      </div>
      <Card className="p-4 md:p-6 print:hidden">
        <form method="get" className="grid items-end gap-4 md:grid-cols-[1fr_1fr_1fr_auto]">
          <input type="hidden" name="show" value="1" />
          {ids.length > 0 && <input type="hidden" name="ids" value={ids.join(",")} />}
          {ids.length === 0 && (
            <>
              <Select id="branch" name="branch" label={t("branch")} defaultValue={branch}>
                <option value="">{t("allBranches")}</option>
                {access.branches.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
              </Select>
              <Select id="status" name="status" label={t("status")} defaultValue={status}>
                <option value="active">{t("statuses.active")}</option>
                <option value="inactive">{t("statuses.inactive")}</option>
                <option value="candidate">{t("statuses.candidate")}</option>
              </Select>
            </>
          )}
          <Input id="valid" name="valid" type="date" label={t("valid")} defaultValue={valid} />
          <button type="submit" className={buttonClasses("primary")}>{t("prepare")}</button>
        </form>
      </Card>

      {!show ? (
        <Notice tone="info" className="print:hidden">{t("howTo")}</Notice>
      ) : rows.length === 0 ? (
        <EmptyState title={t("none")} description={t("noneBody")} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <p className="text-body-sm text-neutral-700" role="status">
              {t("count", { count: rows.length })}
              {withoutPhoto > 0 && ` · ${t("withoutPhoto", { count: withoutPhoto })}`}
            </p>
            <PrintButton label={t("print")} />
          </div>
          <div className="member-cards grid gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-[4mm]">
            {rows.map((row) => (
              <article key={row.memberId} className="member-card paper relative flex flex-col overflow-hidden rounded-[14px] border border-neutral-200 bg-white text-neutral-900 shadow-elev-1 print:shadow-none">
                <header className="flex items-center gap-2 bg-brand px-3 py-1.5 text-white">
                  {logo && (
                    // eslint-disable-next-line @next/next/no-img-element -- printed card
                    <img src={logo} alt="" className="size-6 rounded-full bg-white object-contain" />
                  )}
                  <span className="truncate text-[11px] font-bold tracking-wide uppercase">{church.letterhead?.line ?? church.name}</span>
                  <span className="ml-auto text-[10px] font-semibold">{t("cardTitle")}</span>
                </header>
                <div className="flex flex-1 gap-3 p-3">
                  <span className="flex h-[27mm] w-[21mm] shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 font-display text-h2 font-bold text-neutral-400">
                    {row.photoPath && photos[row.photoPath] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived private link
                      <img src={photos[row.photoPath]} alt="" className="size-full object-cover" />
                    ) : (
                      `${row.lastName.charAt(0)}${row.firstName.charAt(0)}`.toUpperCase()
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p className="text-[13px] leading-tight font-bold uppercase">{row.lastName}</p>
                    <p className="text-[12px] leading-tight font-semibold">{[row.firstName, row.otherNames].filter(Boolean).join(" ")}</p>
                    <p className="mt-1 text-[11px]"><span className="text-neutral-500">{t("number")}</span> <strong>{row.number}</strong></p>
                    <p className="text-[11px] leading-tight text-neutral-700">{branchLabel(row.branchName)}</p>
                    <p className="mt-auto text-[10px] text-neutral-600">{t("validUntil", { date: validLabel })}</p>
                  </div>
                  <span className="size-[18mm] shrink-0 self-end [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: codes.get(row.memberId) ?? "" }} />
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
