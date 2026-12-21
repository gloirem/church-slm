"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAppPath } from "@/i18n/navigation";
import { exportPersonData, inviteToRole, openDocumentFile } from "./actions";

export interface InviteRoleLabels {
  email: string;
  role: string;
  scope: string;
  churchWide: string;
  byEmail: string;
  send: string;
  sending: string;
  linkTitle: string;
  linkBody: string;
  linkField: string;
  copy: string;
  copied: string;
  emailed: string;
  emailFailed: string;
  errors: Record<string, string>;
}

/**
 * Invites someone to a staff role. The places offered follow the role chosen:
 * church-wide and/or the local churches where the inviter may hand it out.
 * The secret link is shown once; the inviter passes it on or has it e-mailed.
 */
export function InviteRoleForm({
  roles,
  branches,
  labels,
}: {
  roles: { id: string; name: string; organization: boolean; branches: string[] }[];
  branches: { id: string; name: string }[];
  labels: InviteRoleLabels;
}) {
  const { locale } = useAppPath();
  const [busy, startTransition] = useTransition();
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [created, setCreated] = useState<{ link: string; email: string; emailed: boolean | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const role = roles.find((row) => row.id === roleId);
  const places = [
    ...(role?.organization ? [{ id: "organization", name: labels.churchWide }] : []),
    ...branches.filter((branch) => role?.branches.includes(branch.id)),
  ];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setCopied(false);
    startTransition(async () => {
      try {
        const outcome = await inviteToRole(locale, formData);
        if (outcome.ok) setCreated({ link: outcome.link, email: outcome.email, emailed: outcome.emailed });
        else setError(outcome.fields?.email ?? outcome.error);
      } catch {
        setError("failed");
      }
    });
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error && <Notice tone="error">{labels.errors[error] ?? labels.errors.failed}</Notice>}
      {created && (
        <div className="flex flex-col gap-3">
          <Notice tone="success" title={labels.linkTitle}>
            {labels.linkBody.replace("{email}", created.email)}
          </Notice>
          {created.emailed === true && <Notice tone="info">{labels.emailed.replace("{email}", created.email)}</Notice>}
          {created.emailed === false && <Notice tone="pending">{labels.emailFailed}</Notice>}
          <Input id="role_invitation_link" label={labels.linkField} value={created.link} readOnly onFocus={(event) => event.currentTarget.select()} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={copy}>
              {labels.copy}
            </Button>
            {copied && <span className="text-body-sm font-medium text-neutral-900">{labels.copied}</span>}
          </div>
        </div>
      )}
      <form noValidate onSubmit={submit} className="grid gap-4 md:grid-cols-3">
        <Input id="role_invite_email" name="email" type="email" autoComplete="off" required label={labels.email} />
        <Select id="role_invite_role" name="role_id" label={labels.role} value={roleId} onChange={(event) => setRoleId(event.currentTarget.value)}>
          {roles.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </Select>
        <Select id="role_invite_scope" name="scope" label={labels.scope} key={roleId}>
          {places.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </Select>
        <label className="flex min-h-11 items-center gap-3 text-body-sm text-neutral-900 md:col-span-2">
          <input type="checkbox" name="by_email" className="size-5 accent-[var(--color-brand)]" />
          {labels.byEmail}
        </label>
        <div className="md:col-span-1 md:justify-self-end">
          <Button type="submit" disabled={busy || places.length === 0} aria-busy={busy || undefined}>
            {busy ? labels.sending : labels.send}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Downloads the copy of a person's data as a JSON file. Each copy is logged. */
export function ExportButton({ requestId, labels }: { requestId: string; labels: { download: string; working: string; done: string; errors: Record<string, string> } }) {
  const [busy, startTransition] = useTransition();
  const [state, setState] = useState<string | null>(null);
  function run() {
    setState(null);
    startTransition(async () => {
      try {
        const outcome = await exportPersonData(requestId);
        if (!outcome.ok) {
          setState(outcome.error);
          return;
        }
        const url = URL.createObjectURL(new Blob([outcome.json], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = outcome.filename;
        link.click();
        URL.revokeObjectURL(url);
        setState("done");
      } catch {
        setState("failed");
      }
    });
  }
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" variant="secondary" onClick={run} disabled={busy} aria-busy={busy || undefined}>
          {busy ? labels.working : labels.download}
        </Button>
      </div>
      {state === "done" && <p className="text-body-sm text-neutral-700">{labels.done}</p>}
      {state && state !== "done" && <Notice tone="error">{labels.errors[state] ?? labels.errors.failed}</Notice>}
    </div>
  );
}

/** Opens a governance file through a two-minute link that the server gives only to those allowed to read it. */
export function OpenFileButton({ versionId, label, failedLabel }: { versionId: string; label: string; failedLabel: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          const result = await openDocumentFile(versionId);
          if (result.ok) {
            window.open(result.url, "_blank", "noopener,noreferrer");
            setState("idle");
          } else setState("failed");
        }}
      >
        {label}
      </Button>
      {state === "failed" && <span className="text-caption text-danger-ink">{failedLabel}</span>}
    </span>
  );
}

/** Builds an Excel workbook in the browser from the tables shown on the page: one sheet per table. */
export function ExcelButton({ fileName, sheets, label }: { fileName: string; sheets: { name: string; header: string[]; rows: (string | number | null)[][] }[]; label: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      disabled={busy || sheets.length === 0}
      onClick={async () => {
        setBusy(true);
        try {
          const { default: writeXlsxFile } = await import("write-excel-file/browser");
          await writeXlsxFile(
            sheets.map((sheet, index) => ({
              sheet: `${index + 1} ${sheet.name}`.replace(/[\\/?*[\]:]/g, " ").slice(0, 31),
              data: [
                sheet.header.map((value) => ({ value, fontWeight: "bold" as const })),
                ...sheet.rows.map((row) => row.map((value) => (value === null ? null : { value }))),
              ],
            })),
          ).toFile(fileName);
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}

/** Opens the browser's print dialog; choosing "Save as PDF" there gives the PDF. */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button type="button" variant="secondary" onClick={() => window.print()}>
      {label}
    </Button>
  );
}
