/** The finance team: its usual posts, and which right each decision needs. No database access here. */
export const DUTIES = ["treasurer", "finance", "pastor", "council", "auditor"] as const;
export type Duty = (typeof DUTIES)[number];
export const isDuty = (value: unknown): value is Duty => typeof value === "string" && (DUTIES as readonly string[]).includes(value);

/** The posts proposed at the start; their names and duties are in the messages. */
export const STARTING_POSTS = [
  { key: "administration", duty: "council", under: null },
  { key: "pastor", duty: "pastor", under: "administration" },
  { key: "finance", duty: "finance", under: "pastor" },
  { key: "treasurer", duty: "treasurer", under: "finance" },
  { key: "assistant", duty: "council", under: "pastor" },
  { key: "auditor", duty: "auditor", under: "administration" },
] as const;

/** Does it (E), checks it (V), approves it (A), or only sees it (C). */
export type Level = "E" | "V" | "A" | "C";
export interface Decision {
  key: string;
  does?: readonly string[];
  checks?: readonly string[];
  approves?: readonly string[];
}
/** Every decision of the finances with the rights the database asks for. */
export const DECISIONS: readonly Decision[] = [
  { key: "enter", does: ["enter"] },
  { key: "validate", checks: ["validate"] },
  { key: "request", does: ["request"] },
  { key: "verify", checks: ["validate"] },
  { key: "pastoral", approves: ["approve"] },
  { key: "authorize", approves: ["authorize"] },
  { key: "pay", does: ["enter"] },
  { key: "recurring", does: ["manage"] },
  { key: "transfer", does: ["enter"], checks: ["validate"] },
  { key: "count", does: ["enter"], checks: ["validate"] },
  { key: "regularise", does: ["manage"] },
  { key: "budget", does: ["manage"] },
  { key: "close", does: ["manage"] },
  { key: "reopen", does: ["authorize"] },
  { key: "thresholds", does: ["manage"] },
  { key: "project", does: ["manage"] },
  { key: "progress", does: ["manage", "authorize"] },
  { key: "pledge", does: ["enter", "manage"] },
  { key: "release", does: ["enter"], checks: ["validate"] },
  { key: "account", does: ["manage"] },
  { key: "rate", does: ["manage"] },
  { key: "explain", does: ["validate", "manage"] },
];
export function levelFor(decision: Decision, rights: readonly string[]): Level | null {
  const has = (codes?: readonly string[]) => codes?.some((code) => rights.includes(code)) ?? false;
  return has(decision.approves) ? "A" : has(decision.checks) ? "V" : has(decision.does) ? "E" : rights.includes("view") ? "C" : null;
}
