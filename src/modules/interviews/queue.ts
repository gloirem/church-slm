import { isWorkSituation } from "@/modules/members/model";

/** An appointment of the day, as `interview_queue` returns it (already in order). The reception desk gets no `pastoral` detail. */
export interface QueueRow {
  id: string;
  branch_id: string;
  person_id: string | null;
  name: string;
  phone: string | null;
  booked_on: string;
  booked_time: string | null;
  counselor_name: string | null;
  source: "website" | "member" | "office";
  status: "booked" | "arrived" | "in_progress" | "done" | "missed" | "cancelled";
  arrived_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  booked_at: string;
  pastoral: boolean;
  topic?: string | null;
  interview_id?: string | null;
  email?: string | null;
  occupation?: string | null;
  district?: string | null;
  home_church?: string | null;
  wants_to_join?: boolean;
}

export const SOURCES: Record<QueueRow["source"], string> = { website: "Site web", member: "Espace membre", office: "Accueil" };

/** "Salarié(e) · Mécanicien · Garage Lumière": what the church knows of someone's work. */
export function workLine(custom: Record<string, string> | null | undefined, situations: Record<string, string>): string {
  const x = custom ?? {};
  const parts = [isWorkSituation(x.situation_pro) ? situations[x.situation_pro]?.replace(/ \([^)]*\)$/, "") : x.situation_pro, x.profession, x.activite];
  return [...new Set(parts.map((part) => (part ?? "").trim()).filter(Boolean))].join(" · ");
}

export function waited(from: string | null, now: Date): string {
  if (!from) return "";
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 60_000));
  return minutes < 1 ? "à l’instant" : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** The coming days a church receives on, `count` of them, today included. */
export function receivingDays(today: string, weekday: number, count: number): string[] {
  const out: string[] = [];
  const day = new Date(`${today}T12:00:00Z`);
  while (out.length < count) {
    if (day.getUTCDay() === weekday) out.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

export function receivingTimes({ from, to, stepMinutes }: { from: string; to: string; stepMinutes: number }): string[] {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const out: string[] = [];
  for (let m = minutes(from); m + stepMinutes <= minutes(to); m += stepMinutes) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
}
