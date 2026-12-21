"use client";

import { useMemo, useState } from "react";
import { Select } from "@/components/ui/field";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { grantRoleToAccount } from "./actions";

export interface GrantLabels {
  account: string;
  role: string;
  where: string;
  churchWide: string;
  submit: string;
  pick: string;
  department: string;
  noDepartment: string;
  departmentHelper: string;
}

/** Gives a role to an existing account; the places offered follow the role chosen. */
export function GrantRoleForm({
  accounts,
  roles,
  branches,
  departments,
  labels,
  formLabels,
}: {
  accounts: { id: string; name: string }[];
  roles: { id: string; code: string; name: string; organization: boolean; branches: string[] }[];
  branches: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  labels: GrantLabels;
  formLabels: ActionFormLabels;
}) {
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const role = roles.find((row) => row.id === roleId);
  const places = useMemo(
    () => [...(role?.organization ? [{ id: "organization", name: labels.churchWide }] : []), ...branches.filter((branch) => role?.branches.includes(branch.id))],
    [role, branches, labels.churchWide],
  );
  return (
    <ActionForm action={grantRoleToAccount} labels={formLabels} submitLabel={labels.submit} resetOnSuccess connected>
      <div className="grid gap-4 md:grid-cols-3">
        <Select id="grant_profile" name="profile_id" label={labels.account} defaultValue="" required>
          <option value="" disabled>{labels.pick}</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </Select>
        <Select id="grant_role" name="role_id" label={labels.role} value={roleId} onChange={(event) => setRoleId(event.target.value)}>
          {roles.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>
        <Select id="grant_scope" name="scope" label={labels.where} key={roleId} defaultValue={places[0]?.id}>
          {places.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
        </Select>
      </div>
      {(role?.code === "department_leader" || role?.code === "team_member") && departments.length > 0 && (
        <Select id="grant_ministry" name="ministry_id" label={labels.department} helper={labels.departmentHelper} defaultValue="">
          <option value="">{labels.noDepartment}</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </Select>
      )}
    </ActionForm>
  );
}

/** Ticks every permission of an area at once, for long lists. */
export function AreaToggle({ area, label }: { area: string; label: string }) {
  return (
    <button
      type="button"
      className="text-caption font-semibold text-primary-700 underline-offset-2 hover:underline"
      onClick={(event) => {
        const box = event.currentTarget.closest("fieldset");
        const inputs = box ? [...box.querySelectorAll<HTMLInputElement>(`input[data-area="${area}"]:not(:disabled)`)] : [];
        const all = inputs.every((input) => input.checked);
        for (const input of inputs) input.checked = !all;
      }}
    >
      {label}
    </button>
  );
}
