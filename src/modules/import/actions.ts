"use server";

import { refresh } from "next/cache";
import { fail, failure, staffContext } from "@/modules/members/context";

type Failure = ReturnType<typeof fail>;
export type StageResult = { ok: true; count: number } | Failure;
export type ApplyStep = { step: string; created: number; updated: number; skipped: number };
export type ApplyResult = { ok: true; steps: ApplyStep[] } | Failure;

const COLLECTION = /^[a-zA-Z][a-zA-Z0-9_]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Keeps one batch of 7.5 records, untouched. The database checks the right to import. */
export async function stageV75(collection: string, rows: unknown, snapshotDate: string): Promise<StageResult> {
  if (!COLLECTION.test(collection) || !Array.isArray(rows) || rows.length === 0 || rows.length > 2000) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("v75_stage", {
    p_organization_id: context.organizationId,
    p_collection: collection,
    p_rows: rows as never,
    p_snapshot_date: DATE.test(snapshotDate) ? snapshotDate : undefined,
  });
  if (error) return failure(error);
  return { ok: true, count: Number(data ?? 0) };
}

/** Fills Church OS from the kept records (churches, departments, families, members). */
export async function applyV75(): Promise<ApplyResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("v75_apply", { p_organization_id: context.organizationId });
  if (error) return failure(error);
  const interviews = await context.supabase.rpc("v75_apply_interviews", { p_organization_id: context.organizationId });
  if (interviews.error) return failure(interviews.error);
  // Level of studies, which the first version of the import did not carry.
  const extra = await context.supabase.rpc("v75_apply_extra", { p_organization_id: context.organizationId });
  if (extra.error) return failure(extra.error);
  refresh();
  return { ok: true, steps: [...(data ?? []), ...(interviews.data ?? [])].map((row) => ({ step: row.step, created: Number(row.created), updated: Number(row.updated), skipped: Number(row.skipped) })) };
}
