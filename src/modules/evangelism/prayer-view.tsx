import { getTranslations } from "next-intl/server";
import { HBars, Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatNumber } from "@/lib/format";
import { ActionForm } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import type { MembersAccess } from "@/modules/members/access";
import { commitToPray, markPrayed, removeCommitment, savePrayerCampaign, sendPrayerRequest, setPrayerCampaignStatus } from "./actions";
import type { loadPrayer } from "./extension-queries";
import { PRAYER_CONFIDENTIALITY, share } from "./model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

type Data = NonNullable<Awaited<ReturnType<typeof loadPrayer>>>;
type Labels = Parameters<typeof ActionForm>[0]["labels"];
type Row = Data["campaigns"][number];

/** Prayer campaigns: anyone in the church joins; coordinators set them up and see participation in numbers. */
export async function PrayerView({ access, data, year, locale, today, formLabels }: { access: MembersAccess; data: Data; year: number; locale: Locale; today: string; formLabels: Labels }) {
  const t = await getTranslations("evangelism");
  const manageBranches = access.branchesFor("evangelism.manage");
  const wholeChurch = manageBranches.length > 0 && manageBranches.length === access.branches.length;
  const mayManage = (row: Row) => (row.branch_id === null ? wholeChurch : manageBranches.some((branch) => branch.id === row.branch_id));
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const campaignTitle = new Map(data.linkedCampaigns.map((row) => [row.id, row.title]));
  const missionTitle = new Map(data.linkedMissions.map((row) => [row.id, row.title]));
  const ministryName = new Map(data.ministries.map((row) => [row.id, row.name]));
  const day = (value: string) => formatDayAndMonth(value, locale);
  const link = (id: string) => `/app/evangelism?tab=prayer&p=${id}&year=${year}`;
  const ofYear = data.campaigns.filter((row) => row.starts_on.startsWith(String(year)) || row.ends_on.startsWith(String(year)) || (row.starts_on <= today && row.ends_on >= today));

  const fields = (row: Row | null) => (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <Input id="pc_title" name="title" label={t("fields.title")} defaultValue={row?.title ?? ""} minLength={3} maxLength={160} required className="md:col-span-2" />
        <Select id="pc_branch" name="branch_id" label={t("fields.branch")} defaultValue={row ? (row.branch_id ?? "") : wholeChurch ? "" : manageBranches[0]?.id}>
          {wholeChurch && <option value="">{t("wholeChurch")}</option>}
          {manageBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </Select>
        <Input id="pc_start" name="starts_on" type="date" label={t("fields.start")} defaultValue={row?.starts_on ?? today} required />
        <Input id="pc_end" name="ends_on" type="date" label={t("fields.end")} defaultValue={row?.ends_on ?? ""} required />
        <Select id="pc_team" name="team_ministry_id" label={t("prayer.team")} defaultValue={row?.team_ministry_id ?? ""}>
          <option value="">—</option>
          {data.ministries.map((ministry) => <option key={ministry.id} value={ministry.id}>{ministry.name}</option>)}
        </Select>
        <Select id="pc_camp" name="campaign_id" label={t("prayer.forCampaign")} defaultValue={row?.campaign_id ?? ""}>
          <option value="">—</option>
          {data.linkedCampaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.title}</option>)}
        </Select>
        <Select id="pc_mission" name="mission_id" label={t("prayer.forMission")} defaultValue={row?.mission_id ?? ""}>
          <option value="">—</option>
          {data.linkedMissions.map((mission) => <option key={mission.id} value={mission.id}>{mission.title}</option>)}
        </Select>
        <Input id="pc_place" name="meeting_place" label={t("prayer.place")} defaultValue={row?.meeting_place ?? ""} maxLength={300} />
      </div>
      <Input id="pc_sched" name="schedule" label={t("prayer.schedule")} defaultValue={row?.schedule ?? ""} maxLength={500} />
      <Textarea id="pc_points" name="prayer_points" label={t("prayer.points")} defaultValue={row?.prayer_points ?? ""} maxLength={4000} rows={4} />
    </>
  );

  const s = data.selected;
  if (s) {
    const mine = data.commitments.filter((row) => row.person_id === data.me?.id);
    const manage = mayManage(s);
    const open = s.status === "open";
    const sum = data.summary;
    return (
      <>
        <Panel title={s.title} description={[s.branch_id ? branchName.get(s.branch_id) : t("wholeChurch"), `${day(s.starts_on)} – ${day(s.ends_on)}`, s.schedule, s.meeting_place].filter(Boolean).join(" · ")}>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/app/evangelism?tab=prayer&year=${year}`} className="text-body-sm text-primary-700 underline-offset-2 hover:underline">← {t("prayer.all")}</Link>
            <Badge tone={open ? "success" : "neutral"}>{t(`prayerStatus.${s.status}`)}</Badge>
            {s.campaign_id && campaignTitle.get(s.campaign_id) && <Badge tone="info">{campaignTitle.get(s.campaign_id)}</Badge>}
            {s.mission_id && missionTitle.get(s.mission_id) && <Badge tone="info">{missionTitle.get(s.mission_id)}</Badge>}
            {s.team_ministry_id && ministryName.get(s.team_ministry_id) && <Badge>{ministryName.get(s.team_ministry_id)}</Badge>}
          </div>
          {s.prayer_points && (
            <div>
              <h3 className="font-display text-h3 font-semibold text-neutral-900">{t("prayer.points")}</h3>
              <p className="whitespace-pre-line text-body text-neutral-800">{s.prayer_points}</p>
            </div>
          )}
          {sum && (
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
              <Kpi label={t("prayer.participants")} value={formatNumber(sum.participants, locale)} />
              <Kpi label={t("prayer.commitments")} value={formatNumber(sum.commitments, locale)} />
              <Kpi label={t("prayer.prayed")} value={formatNumber(sum.prayed, locale)} note={share(sum.prayed, sum.commitments) === null ? undefined : `${share(sum.prayed, sum.commitments)}\u00a0%`} />
              <Kpi label={t("prayer.requests")} value={formatNumber(sum.requests, locale)} note={t("prayer.requestsNote")} />
            </dl>
          )}
          {manage && (
            <div className="flex flex-wrap gap-2">
              <ActionForm action={setPrayerCampaignStatus.bind(null, s.id, open ? "closed" : "open")} labels={formLabels} submitLabel={open ? t("prayer.close") : t("prayer.reopen")} variant="secondary" connected quiet />
            </div>
          )}
          {manage && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("campaign.edit")}</summary>
              <ActionForm action={savePrayerCampaign.bind(null, s.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                {fields(s)}
              </ActionForm>
            </details>
          )}
        </Panel>

        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("prayer.mine")} description={t("prayer.mineBody")}>
            {!data.me ? (
              <Notice tone="info">{t("prayer.noPerson")}</Notice>
            ) : (
              <>
                {mine.length === 0 ? <p className="text-body-sm text-neutral-600">{t("prayer.noneMine")}</p> : (
                  <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
                    {mine.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>{day(row.slot_on)}{row.slot_label ? ` · ${row.slot_label}` : ""}</span>
                        <span className="flex flex-wrap items-center gap-1">
                          {row.prayed ? <Badge tone="success">{t("prayer.done")}</Badge> : (
                            <>
                              {row.slot_on <= today && <ActionForm action={markPrayed.bind(null, row.id)} labels={formLabels} submitLabel={t("prayer.markDone")} variant="secondary" connected quiet />}
                              <ActionForm action={removeCommitment.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet />
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {open && (
                  <ActionForm action={commitToPray.bind(null, s.id, data.me.id)} labels={formLabels} submitLabel={t("prayer.commit")} variant="secondary" connected resetOnSuccess>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Input id="cm_day" name="slot_on" type="date" label={t("field.date")} min={s.starts_on > today ? s.starts_on : today} max={s.ends_on} defaultValue={s.starts_on > today ? s.starts_on : today <= s.ends_on ? today : s.ends_on} required />
                      <Input id="cm_slot" name="slot_label" label={t("prayer.slot")} maxLength={40} placeholder="05:00" />
                    </div>
                  </ActionForm>
                )}
              </>
            )}
          </Panel>
          <Panel title={t("prayer.request")} description={t("prayer.requestBody")}>
            {!data.me ? (
              <Notice tone="info">{t("prayer.noPerson")}</Notice>
            ) : (
              <ActionForm action={sendPrayerRequest.bind(null, s.id, data.me.id, data.me.primary_branch_id)} labels={formLabels} submitLabel={t("prayer.send")} connected resetOnSuccess>
                <Input id="pr_title" name="title" label={t("prayer.requestTitle")} maxLength={160} required />
                <Textarea id="pr_desc" name="description" label={t("prayer.requestText")} maxLength={4000} rows={3} />
                <Select id="pr_conf" name="confidentiality" label={t("prayer.who")} defaultValue="private">
                  {PRAYER_CONFIDENTIALITY.map((value) => <option key={value} value={value}>{t(`confidentiality.${value}`)}</option>)}
                </Select>
              </ActionForm>
            )}
          </Panel>
        </div>

        {manage && sum && sum.by_day.length > 0 && (
          <Panel title={t("prayer.byDay")} description={t("prayer.byDayBody")}>
            <HBars rows={sum.by_day.map((row) => ({ label: day(row.day), value: row.commitments, hint: t("prayer.prayedOf", { count: row.prayed }) }))} format={(value) => formatNumber(value, locale)} />
          </Panel>
        )}
      </>
    );
  }

  const canCreate = manageBranches.length > 0;
  return (
    <Panel title={t("prayer.title")} description={t("prayer.body")}>
      {ofYear.length === 0 ? <p className="text-body-sm text-neutral-600">{t("prayer.none")}</p> : (
        <ul className="flex flex-col divide-y divide-neutral-200">
          {ofYear.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <Link href={link(row.id)} className="min-w-0">
                <span className="block font-medium text-neutral-900 hover:text-primary-700">{row.title}</span>
                <span className="text-caption text-neutral-600">{[row.branch_id ? branchName.get(row.branch_id) : t("wholeChurch"), `${day(row.starts_on)} – ${day(row.ends_on)}`, row.schedule].filter(Boolean).join(" · ")}</span>
              </Link>
              <Badge tone={row.status === "open" ? "success" : "neutral"}>{t(`prayerStatus.${row.status}`)}</Badge>
              <DeleteRecord kind="prayer_campaign" id={row.id} allowed={access.can("evangelism.manage")} />
            </li>
          ))}
        </ul>
      )}
      {canCreate && (
        <details>
          <summary className="cursor-pointer text-body-sm font-medium text-primary-700">{t("prayer.new")}</summary>
          <ActionForm action={savePrayerCampaign.bind(null, null)} labels={formLabels} submitLabel={t("prayer.create")} connected resetOnSuccess>
            {fields(null)}
          </ActionForm>
        </details>
      )}
    </Panel>
  );
}
