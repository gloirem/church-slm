import { CountryField, PhoneField, PlaceProvider } from "@/modules/members/place-fields";
import { getPlaceWords } from "@/modules/members/place-words";
import { getTranslations } from "next-intl/server";
import { Kpi } from "@/components/ui/charts";
import { cn } from "@/components/ui/cn";
import { Input, Select, Textarea } from "@/components/ui/field";
import { FileButtons } from "@/components/ui/file-buttons";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatNumber, formatShortDate } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { revokeRole, revokeRoleInvitation } from "@/modules/governance/actions";
import { InviteRoleForm } from "@/modules/governance/client";
import { roleName } from "@/modules/governance/model";
import type { MembersAccess } from "@/modules/members/access";
import { addPastor, archiveRole, createBranch, createRole, removePastor, updateBranch, updateOrganization, updateRole } from "./actions";
import { AreaToggle, GrantRoleForm } from "./client";
import { showPhone } from "@/modules/auth/phone";
import { LoginTools, type LoginToolsLabels } from "./login-tools";
import { areaLabel, groupPermissions, permissionLabel } from "./permission-labels";
import type { ChurchBranch, loadAccounts, loadRoles, loadSettings, RoleRow } from "./queries";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export interface AdminContext {
  access: MembersAccess;
  locale: Locale;
  timeZone: string;
  formLabels: ActionFormLabels;
}

export const ADMIN_PAGES = [
  { key: "accounts", href: "/app/admin" },
  { key: "roles", href: "/app/admin/roles" },
  { key: "churches", href: "/app/admin/churches" },
  { key: "settings", href: "/app/admin/settings" },
  { key: "appearance", href: "/app/admin/appearance" },
  { key: "bin", href: "/app/admin/bin" },
] as const;
export type AdminPage = (typeof ADMIN_PAGES)[number]["key"];

/** The four screens of Administration, as tabs on small screens. */
export async function AdminTabs({ current }: { current: AdminPage }) {
  const t = await getTranslations("administration");
  return (
    <nav aria-label={t("title")} className="flex gap-1 overflow-x-auto rounded-full bg-neutral-100 p-1 print:hidden">
      {ADMIN_PAGES.map((page) => (
        <Link
          key={page.key}
          href={page.href}
          aria-current={page.key === current ? "page" : undefined}
          className={cn("whitespace-nowrap rounded-full px-4 py-2 text-body-sm font-semibold", page.key === current ? "bg-neutral-0 text-neutral-900 shadow-elev-1" : "text-neutral-600 hover:text-neutral-900")}
        >
          {t(`pages.${page.key}`)}
        </Link>
      ))}
    </nav>
  );
}

// Comptes -----------------------------------------------------------------------------------------

export async function AccountsView({ context, data }: { context: AdminContext; data: NonNullable<Awaited<ReturnType<typeof loadAccounts>>> }) {
  const [t, g] = await Promise.all([getTranslations("administration"), getTranslations("governance")]);
  const { locale, timeZone, formLabels, access } = context;
  const date = (value: string) => formatShortDate(value, locale, timeZone);
  const where = (scope: string, branch: string | null) => (scope === "branch" ? (branch ?? "—") : t("accounts.churchWide"));
  const roles = data.grantable
    .map((role) => ({ id: role.id, code: role.code, name: roleName(role.name, locale), organization: role.organization, branches: role.branches }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const canManage = access.can("access.manage");
  const loginLabels: LoginToolsLabels = {
    open: t("accounts.login.open"), phone: t("accounts.login.phone"), phoneHelper: t("accounts.login.phoneHelper"), save: t("accounts.login.save"), password: t("accounts.login.password"),
    passwordHelp: t("accounts.login.passwordHelp"), passwordConfirm: t("accounts.login.passwordConfirm"), passwordReady: t("accounts.login.passwordReady"), message: t("accounts.login.message"),
    share: { field: t("accounts.login.field"), copy: t("accounts.login.copy"), copied: t("accounts.login.copied"), whatsapp: t("accounts.login.whatsapp") },
  };
  const withRole = data.accounts.filter((account) => account.roles.length > 0).length;
  const others = data.accounts.filter((account) => !account.is_me).map((account) => ({ id: account.profile_id, name: account.email && account.name !== account.email ? `${account.name} · ${account.email}` : (account.name ?? account.profile_id) }));

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("accounts.kpiAccounts")} value={formatNumber(data.accounts.length, locale)} icon="users" />
        <Kpi label={t("accounts.kpiWithRole")} value={formatNumber(withRole, locale)} icon="check" />
        <Kpi label={t("accounts.kpiMembersOnly")} value={formatNumber(data.accounts.length - withRole, locale)} />
        <Kpi label={t("accounts.kpiInvitations")} value={formatNumber(data.invitations.length, locale)} tone={data.invitations.length ? "warn" : "neutral"} />
      </dl>

      {canManage && data.grantableFailed && <Notice tone="error">{t("accounts.rolesFailed")}</Notice>}
      {canManage && roles.length > 0 && (
        <div className="grid gap-6 [&>*]:min-w-0">
          <Panel title={t("accounts.grantTitle")} description={t("accounts.grantBody")}>
            {others.length === 0 ? (
              <Notice tone="info">{t("accounts.noOtherAccount")}</Notice>
            ) : (
              <GrantRoleForm
                accounts={others}
                roles={roles}
                branches={access.branches}
                departments={data.departments}
                formLabels={formLabels}
                labels={{ account: t("accounts.account"), role: t("accounts.role"), where: t("accounts.where"), churchWide: t("accounts.churchWide"), submit: t("accounts.grant"), pick: t("accounts.pick"), department: t("accounts.department"), noDepartment: t("accounts.noDepartment"), departmentHelper: t("accounts.departmentHelper") }}
              />
            )}
          </Panel>
          <Panel title={t("accounts.inviteTitle")} description={t("accounts.inviteBody")}>
            <InviteRoleForm
              roles={roles}
              branches={access.branches}
              labels={{
                email: g("access.email"), role: g("access.role"), scope: g("access.where"), churchWide: g("access.churchWide"), byEmail: g("access.byEmail"),
                send: g("access.send"), sending: g("access.sending"), linkTitle: g("access.linkTitle"), linkBody: g.raw("access.linkBody") as string, linkField: g("access.linkField"),
                copy: g("access.copy"), copied: g("access.copied"), whatsapp: g("access.whatsapp"), message: g("access.message"), emailed: g.raw("access.emailed") as string, emailFailed: g("access.emailFailed"),
                errors: { ...formLabels.errors, ...formLabels.fields },
              }}
            />
          </Panel>
        </div>
      )}

      <Panel title={t("accounts.listTitle")} description={t("accounts.listBody")}>
        <div className="flex flex-col">
          <div className="hidden grid-cols-[2fr_1.3fr_2.2fr_1fr] gap-4 border-b border-neutral-200 pb-2 text-caption font-semibold uppercase tracking-wide text-neutral-500 md:grid">
            <span>{t("accounts.colUser")}</span>
            <span>{t("accounts.colChurch")}</span>
            <span>{t("accounts.colRoles")}</span>
            <span>{t("accounts.colActive")}</span>
          </div>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.accounts.map((account) => (
              <li key={account.profile_id} className="grid gap-2 py-3 md:grid-cols-[2fr_1.3fr_2.2fr_1fr] md:gap-4">
                <div className="min-w-0">
                  <span className="block font-semibold text-neutral-900">{account.name}{account.is_me && <span className="ml-2"><Badge tone="info">{t("accounts.you")}</Badge></span>}</span>
                  {account.email && <span className="block truncate text-neutral-600">{account.email}</span>}
                  {account.phone && <span className="block text-neutral-600">{showPhone(account.phone)}</span>}
                  {account.person_id ? (
                    <Link href={`/app/members/${account.person_id}`} className="text-caption font-semibold text-brand hover:underline">{t("accounts.openRecord")}</Link>
                  ) : (
                    <span className="text-caption text-neutral-500">{t("accounts.noRecord")}</span>
                  )}
                  {(account.is_me || account.can_help) && <LoginTools profileId={account.profile_id} phone={account.phone} canHelp={account.can_help} labels={loginLabels} formLabels={formLabels} />}
                </div>
                <div className="text-neutral-700"><span className="block text-caption text-neutral-500 md:hidden">{t("accounts.colChurch")}</span>{account.branch_name ?? "—"}</div>
                <div className="min-w-0">
                  {account.roles.length === 0 ? (
                    <span className="text-neutral-600">{t("accounts.memberOnly")}</span>
                  ) : (
                    <ul className="flex flex-col gap-1.5">
                      {account.roles.map((role) => (
                        <li key={role.id} className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-neutral-900">{roleName(role.role_name, locale)}</span>
                          <span className="text-neutral-600">· {where(role.scope_type, role.branch_name)}</span>
                          {canManage && role.can_revoke && (
                            <ActionForm action={revokeRole.bind(null, role.id)} labels={formLabels} submitLabel={t("accounts.withdraw")} variant="secondary" confirm={t("accounts.withdrawConfirm", { role: roleName(role.role_name, locale), name: account.name ?? "" })} connected quiet />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 md:block">
                  {account.status === "active" ? <Badge tone="success">{t("accounts.active")}</Badge> : <Badge tone="neutral">{t("accounts.inactive")}</Badge>}
                  <span className="text-caption text-neutral-500 md:mt-1 md:block">{account.last_seen_at ? t("accounts.lastSeen", { date: date(account.last_seen_at) }) : t("accounts.neverSeen")}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      {data.invitations.length > 0 && (
        <Panel title={t("accounts.invitationsTitle")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.invitations.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium text-neutral-900">{row.email}</span>
                  <span className="block text-neutral-600">{roleName(row.role_name, locale)} · {where(row.scope_type, row.branch_name)} · {t("accounts.expires", { date: date(row.expires_at) })}</span>
                </span>
                {canManage && <ActionForm action={revokeRoleInvitation.bind(null, row.id)} labels={formLabels} submitLabel={t("accounts.cancelInvite")} variant="secondary" confirm={t("accounts.cancelInviteConfirm")} connected quiet />}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

// Rôles -------------------------------------------------------------------------------------------

function PermissionBoxes({ held, checked, locale, toggle }: { held: string[]; checked: string[]; locale: Locale; toggle: string }) {
  const ticked = new Set(checked);
  return (
    <fieldset className="flex flex-col gap-4">
      {groupPermissions(held).map(({ area, codes }) => (
        <div key={area?.key ?? "other"} className="rounded-xl border border-neutral-200 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-body-sm font-semibold text-neutral-900">{area ? areaLabel(area, locale) : "—"}</p>
            <AreaToggle area={area?.key ?? "other"} label={toggle} />
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {codes.map((code) => (
              <label key={code} className="flex items-start gap-2 text-body-sm text-neutral-800">
                <input type="checkbox" name="permission" value={code} defaultChecked={ticked.has(code)} data-area={area?.key ?? "other"} className="mt-1 size-4 shrink-0" />
                <span>{permissionLabel(code, locale)}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

function RoleSummary({ role, locale }: { role: RoleRow; locale: Locale }) {
  return (
    <div className="flex flex-col gap-3">
      {groupPermissions(role.permissions).map(({ area, codes }) => (
        <div key={area?.key ?? "other"}>
          <p className="text-caption font-semibold uppercase tracking-wide text-neutral-500">{area ? areaLabel(area, locale) : "—"}</p>
          <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-5 text-body-sm text-neutral-700">
            {codes.map((code) => <li key={code}>{permissionLabel(code, locale)}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

export async function RolesView({ context, data }: { context: AdminContext; data: NonNullable<Awaited<ReturnType<typeof loadRoles>>> }) {
  const t = await getTranslations("administration");
  const { locale, formLabels, access } = context;
  const canEdit = access.can("roles.manage");
  const name = (role: RoleRow) => roleName(role.name, locale) || role.code;
  const sorted = [...data.roles].sort((a, b) => Number(a.is_system) - Number(b.is_system) || name(a).localeCompare(name(b), locale));
  const scope = (value: string) => t(`roles.scope.${value === "branch" ? "branch" : value === "region" ? "region" : "organization"}`);

  return (
    <>
      <Notice tone="info">{t("roles.intro")}</Notice>

      {canEdit && (
        <Panel title={t("roles.createTitle")} description={t("roles.createBody")}>
          <details className="group">
            <summary className="cursor-pointer text-body-sm font-semibold text-brand">{t("roles.createOpen")}</summary>
            <div className="mt-4">
              <ActionForm action={createRole} labels={formLabels} submitLabel={t("roles.create")} resetOnSuccess connected>
                <div className="grid gap-4 md:grid-cols-2">
                  <Input id="role_name_new" name="name" label={t("roles.name")} helper={t("roles.nameHelper")} maxLength={80} required />
                  <Select id="role_scope_new" name="scope" label={t("roles.scopeLabel")} defaultValue="organization">
                    <option value="organization">{t("roles.scope.organization")}</option>
                    <option value="branch">{t("roles.scope.branch")}</option>
                  </Select>
                </div>
                <p className="text-body-sm text-neutral-600">{t("roles.onlyHeld")}</p>
                <PermissionBoxes held={data.held} checked={[]} locale={locale} toggle={t("roles.toggleArea")} />
              </ActionForm>
            </div>
          </details>
        </Panel>
      )}

      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        {sorted.map((role) => (
          <Panel key={role.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-h3 font-semibold text-neutral-900">{name(role)}</h2>
                <p className="text-body-sm text-neutral-600">{scope(role.max_scope)} · {t("roles.holders", { count: role.holders })}</p>
              </div>
              {role.is_system ? <Badge tone="neutral">{t("roles.system")}</Badge> : <Badge tone="info">{t("roles.own")}</Badge>}
            </div>
            <details>
              <summary className="cursor-pointer text-body-sm font-semibold text-brand">{t("roles.allows", { count: role.permissions.length })}</summary>
              <div className="mt-3"><RoleSummary role={role} locale={locale} /></div>
            </details>
            {canEdit && !role.is_system && (
              <details>
                <summary className="cursor-pointer text-body-sm font-semibold text-brand">{t("roles.edit")}</summary>
                <div className="mt-4 flex flex-col gap-4">
                  <ActionForm action={updateRole.bind(null, role.id)} labels={formLabels} submitLabel={t("roles.save")} connected>
                    <Input id={`role_name_${role.id}`} name="name" label={t("roles.name")} defaultValue={name(role)} maxLength={80} required />
                    <PermissionBoxes held={[...new Set([...data.held, ...role.permissions])].sort()} checked={role.permissions} locale={locale} toggle={t("roles.toggleArea")} />
                  </ActionForm>
                  <ActionForm action={archiveRole.bind(null, role.id)} labels={formLabels} submitLabel={t("roles.archive")} variant="secondary" confirm={t("roles.archiveConfirm", { role: name(role) })} connected quiet />
                </div>
              </details>
            )}
          </Panel>
        ))}
      </div>
    </>
  );
}

// Églises -----------------------------------------------------------------------------------------

function BranchFields({ t, branch, idPrefix, place }: { t: Awaited<ReturnType<typeof getTranslations<"administration">>>; branch?: ChurchBranch; idPrefix: string; place: Awaited<ReturnType<typeof getPlaceWords>> }) {
  const f = (name: string) => `${idPrefix}_${name}`;
  return (
    <PlaceProvider country={branch?.addr_country ?? "CD"} province="" names={place.names} words={place.words}>
      <div className="grid gap-4 md:grid-cols-3">
        <Input id={f("name")} name="name" label={t("churches.name")} defaultValue={branch?.name} maxLength={120} required />
        <Input id={f("code")} name="code" label={t("churches.code")} helper={t("churches.codeHelper")} defaultValue={branch?.code} maxLength={20} required />
        <Select id={f("status")} name="status" label={t("churches.status")} defaultValue={branch?.status ?? "active"}>
          <option value="active">{t("churches.statusActive")}</option>
          <option value="inactive">{t("churches.statusInactive")}</option>
        </Select>
        <Input id={f("pastor")} name="pastor_name" label={t("churches.pastor")} defaultValue={branch?.pastor_name ?? ""} maxLength={120} />
        <PhoneField id={f("phone")} name="phone" label={t("churches.phone")} value={branch?.phone ?? ""} />
        <Input id={f("email")} name="email" type="email" label={t("churches.email")} defaultValue={branch?.email ?? ""} maxLength={200} />
        <Input id={f("location")} name="location" label={t("churches.location")} defaultValue={branch?.location ?? ""} maxLength={200} />
        <Input id={f("founded")} name="founded_on" type="date" label={t("churches.founded")} defaultValue={branch?.founded_on ?? ""} />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Input id={f("addr_number")} name="addr_number" label={t("churches.addr_number")} defaultValue={branch?.addr_number ?? ""} maxLength={20} />
        <Input id={f("avenue")} name="addr_avenue" label={t("churches.avenue")} defaultValue={branch?.addr_avenue ?? ""} maxLength={120} />
        <Input id={f("quarter")} name="addr_quarter" label={t("churches.quarter")} defaultValue={branch?.addr_quarter ?? ""} maxLength={120} />
        <Input id={f("commune")} name="addr_commune" label={t("churches.commune")} defaultValue={branch?.addr_commune ?? ""} maxLength={120} />
        <Input id={f("city")} name="addr_city" label={t("churches.city")} defaultValue={branch?.addr_city ?? ""} maxLength={120} />
        <CountryField id={f("country")} name="addr_country" label={t("churches.country")} />
      </div>
      <Textarea id={f("address")} name="address" label={t("churches.address")} helper={t("churches.addressHelper")} defaultValue={branch?.address ?? ""} rows={2} maxLength={500} />
    </PlaceProvider>
  );
}

export async function ChurchesView({ context, data }: { context: AdminContext; data: ChurchBranch[] }) {
  const t = await getTranslations("administration");
  const { locale, timeZone, formLabels, access } = context;
  const canEdit = access.can("structure.manage");
  const total = data.reduce((sum, branch) => sum + branch.members, 0);
  const place = await getPlaceWords(locale);

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t("churches.kpiChurches")} value={formatNumber(data.length, locale)} icon="globe" />
        <Kpi label={t("churches.kpiActive")} value={formatNumber(data.filter((branch) => branch.status === "active").length, locale)} />
        <Kpi label={t("churches.kpiMembers")} value={formatNumber(total, locale)} icon="users" />
      </dl>

      {canEdit && (
        <Panel title={t("churches.createTitle")} description={t("churches.createBody")}>
          <details>
            <summary className="cursor-pointer text-body-sm font-semibold text-brand">{t("churches.createOpen")}</summary>
            <div className="mt-4">
              <ActionForm action={createBranch} labels={formLabels} submitLabel={t("churches.create")} resetOnSuccess connected>
                <BranchFields t={t} place={place} idPrefix="new_branch" />
              </ActionForm>
            </div>
          </details>
        </Panel>
      )}

      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        {data.map((branch) => (
          <Panel key={branch.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-h3 font-semibold text-neutral-900">{branch.name}</h2>
                <p className="text-body-sm text-neutral-600">{branch.code} · <Link href={`/app/members?branch=${branch.id}`} className="text-link underline underline-offset-4">{t("churches.members", { count: branch.members })}</Link></p>
              </div>
              <div className="flex gap-2">
                <Badge tone={branch.is_headquarters ? "info" : "neutral"}>{branch.is_headquarters ? t("churches.headquarters") : t("churches.extension")}</Badge>
                {branch.status !== "active" && <Badge tone="warning">{t("churches.statusInactive")}</Badge>}
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-2 text-body-sm sm:grid-cols-2">
              {(
                [
                  ["pastor", branch.pastor_name],
                  ["phone", branch.phone],
                  ["email", branch.email],
                  ["location", branch.location],
                  ["address", branch.address],
                  ["founded", branch.founded_on ? formatShortDate(branch.founded_on, locale, timeZone) : null],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-caption text-neutral-500">{t(`churches.${key}`)}</dt>
                  <dd className="break-words text-neutral-900">{value || "—"}</dd>
                </div>
              ))}
            </dl>
            {canEdit && (
              <details>
                <summary className="cursor-pointer text-body-sm font-semibold text-brand">{t("churches.edit")}</summary>
                <div className="mt-4">
                  <ActionForm action={updateBranch.bind(null, branch.id)} labels={formLabels} submitLabel={t("churches.save")} connected>
                    <BranchFields t={t} place={place} branch={branch} idPrefix={`b_${branch.id.slice(0, 8)}`} />
                  </ActionForm>
                </div>
              </details>
            )}
            <DeleteRecord kind="branch" id={branch.id} allowed={!branch.is_headquarters && access.can("structure.manage")} />
          </Panel>
        ))}
      </div>
    </>
  );
}

// Paramètres --------------------------------------------------------------------------------------

const TIME_ZONES = ["Africa/Lubumbashi", "Africa/Kinshasa", "Africa/Johannesburg", "Africa/Lusaka", "Europe/Brussels", "Europe/Paris", "UTC"];

export async function SettingsView({ context, data, branches, externalSite, lastBackup, backupIsOld }: { lastBackup: string | null; backupIsOld: boolean; externalSite?: string; context: AdminContext; data: NonNullable<Awaited<ReturnType<typeof loadSettings>>>; branches: { id: string; name: string }[] }) {
  const t = await getTranslations("administration");
  const { formLabels, access } = context;
  const canOrg = access.can("organization.edit");
  const canSettings = access.can("settings.manage");
  const branchName = new Map(branches.map((branch) => [branch.id, branch.name]));
  const zones = TIME_ZONES.includes(data.organization.timezone) ? TIME_ZONES : [data.organization.timezone, ...TIME_ZONES];

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={t("settings.identityTitle")} description={t("settings.identityBody")}>
          <ActionForm action={updateOrganization} labels={formLabels} submitLabel={t("settings.save")} connected allowed={canOrg}>
            <Input id="org_name" name="name" label={t("settings.name")} defaultValue={data.organization.name} maxLength={160} required disabled={!canOrg} />
            <div className="grid gap-4 md:grid-cols-2">
              <Select id="org_locale" name="default_locale" label={t("settings.language")} defaultValue={data.organization.default_locale} disabled={!canOrg}>
                <option value="fr">Français</option>
                <option value="en">English</option>
              </Select>
              <Select id="org_tz" name="timezone" label={t("settings.timezone")} defaultValue={data.organization.timezone} disabled={!canOrg}>
                {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
              </Select>
            </div>
            <p className="text-body-sm text-neutral-600">{t("settings.currency", { currency: data.organization.base_currency })}</p>
          </ActionForm>
        </Panel>

        <Panel title={t("settings.pastorsTitle")} description={t("settings.pastorsBody")}>
          {data.pastors.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("settings.noPastors")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {data.pastors.map((pastor) => (
                <li key={pastor.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium text-neutral-900">{pastor.name}</span>
                    <span className="block text-neutral-600">{pastor.branch_id ? branchName.get(pastor.branch_id) ?? "—" : t("settings.allChurches")}</span>
                  </span>
                  {canSettings && <ActionForm action={removePastor.bind(null, pastor.id)} labels={formLabels} submitLabel={t("settings.remove")} variant="secondary" confirm={t("settings.removeConfirm", { name: pastor.name })} connected quiet />}
                </li>
              ))}
            </ul>
          )}
          {canSettings && (
            <ActionForm action={addPastor} labels={formLabels} submitLabel={t("settings.addPastor")} resetOnSuccess connected>
              <div className="grid gap-4 md:grid-cols-2">
                <Input id="pastor_name" name="name" label={t("settings.pastorName")} placeholder={t("settings.pastorPlaceholder")} maxLength={120} required />
                <Select id="pastor_branch" name="branch_id" label={t("settings.pastorChurch")} defaultValue="">
                  <option value="">{t("settings.allChurches")}</option>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </Select>
              </div>
            </ActionForm>
          )}
        </Panel>
      </div>

      <Panel title={t("backup.title")} description={t("backup.body")}>
        <p className="text-body-sm text-neutral-900">
          {lastBackup ? t("backup.last", { date: formatShortDate(lastBackup, context.locale, context.timeZone) }) : t("backup.never")} {backupIsOld && <strong>{t("backup.old")}</strong>}
        </p>
        <p className="text-body-sm text-neutral-600">{t("backup.privacy")}</p>
        <div className="flex flex-wrap gap-2">
          <FileButtons locale={context.locale} path="/app/admin/settings/backup" labels={{ xlsx: t("backup.take"), busy: t("backup.busy"), failed: t("backup.failed") }} />
        </div>
      </Panel>

      <Panel title={t("settings.moreTitle")}>
        <ul className="grid gap-3 text-body-sm md:grid-cols-3">
          {(
            [
              ["/app/website/profile", "profile"],
              ["/app/import", "import"],
              ["/app/governance?tab=audit", "audit"],
            ] as const
          ).filter(([, key]) => key !== "profile" || !externalSite).map(([href, key]) => (
            <li key={key}>
              <Link href={href} className="block rounded-xl border border-neutral-200 p-3 hover:border-brand/40 hover:bg-brand-soft">
                <span className="block font-semibold text-neutral-900">{t(`settings.more.${key}`)}</span>
                <span className="block text-neutral-600">{t(`settings.more.${key}Body`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

