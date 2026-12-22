export const ACADEMY_TABS = ["overview", "catalogue", "students", "applications", "instructors", "classes", "finance", "certificates", "settings"] as const;
export type AcademyTab = (typeof ACADEMY_TABS)[number];
export const isAcademyTab = (value: unknown): value is AcademyTab => typeof value === "string" && (ACADEMY_TABS as readonly string[]).includes(value);

export const CATALOGUE_STATUSES = ["draft", "published", "archived"] as const;
export const LESSON_KINDS = ["text", "video", "pdf", "audio", "live"] as const;
export const RESOURCE_KINDS = ["pdf", "audio", "image", "other"] as const;
export const PACES = ["self_paced", "instructor_led"] as const;
export const DELIVERIES = ["online", "physical", "hybrid"] as const;
export const CLASS_STATUSES = ["planned", "open", "running", "closed", "cancelled"] as const;
export const SESSION_KINDS = ["physical", "live", "recorded"] as const;
export const SESSION_STATUSES = ["scheduled", "held", "cancelled"] as const;
export const ATTENDANCE_STATUSES = ["present", "late", "absent", "excused"] as const;
export const ENROLMENT_STATUSES = ["requested", "enrolled", "completed", "failed", "withdrawn", "declined"] as const;
export const ASSESSMENT_KINDS = ["quiz", "exam", "assignment", "essay", "practical"] as const;
export const QUESTION_KINDS = ["single", "multiple", "short", "long"] as const;
export const STUDENT_STATUSES = ["active", "suspended", "withdrawn", "graduated"] as const;
export const INSTRUCTOR_STATUSES = ["pending", "approved", "suspended", "retired"] as const;
export const FEE_KINDS = ["registration", "course", "programme"] as const;
export const CURRENCIES = ["USD", "CDF"] as const;
export const PAYMENT_METHODS = ["cash", "mobile_money", "bank", "other"] as const;
export const CERTIFICATE_STATUSES = ["valid", "revoked", "superseded"] as const;

/** Files kept in private storage: lesson material, signatures, student work. */
export const CONTENT_TYPES: Record<string, { ext: string; kind: (typeof RESOURCE_KINDS)[number] }> = {
  "application/pdf": { ext: "pdf", kind: "pdf" },
  "audio/mpeg": { ext: "mp3", kind: "audio" },
  "audio/mp4": { ext: "m4a", kind: "audio" },
  "audio/x-m4a": { ext: "m4a", kind: "audio" },
  "audio/ogg": { ext: "ogg", kind: "audio" },
  "image/jpeg": { ext: "jpg", kind: "image" },
  "image/png": { ext: "png", kind: "image" },
  "image/webp": { ext: "webp", kind: "image" },
};
export const SUBMISSION_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
export const MAX_CONTENT_BYTES = 50 * 1024 * 1024;
export const MAX_SUBMISSION_BYTES = 10 * 1024 * 1024;
export const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;

/** A file name the storage paths accept: ASCII letters, digits, dot, dash, underscore; the right extension. */
export function storedFileName(original: string, extension: string): string {
  const base = original
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.[^.]*$/, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(0, 80);
  return `${base || "fichier"}.${extension}`;
}

/** YouTube or Vimeo address turned into its embeddable form; null for anything else. */
export function embedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`;
    if (host === "youtube.com") {
      const id = u.searchParams.get("v") ?? (u.pathname.startsWith("/embed/") ? u.pathname.slice(7) : null);
      return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "vimeo.com") return /^\/\d+$/.test(u.pathname) ? `https://player.vimeo.com/video${u.pathname}` : null;
    if (host === "player.vimeo.com") return u.toString();
    return null;
  } catch {
    return null;
  }
}

export interface CourseResult {
  lessons: number;
  lessons_done: number;
  lesson_percent: number | null;
  sessions: number;
  present: number;
  attendance_percent: number | null;
  score: number | null;
  pass_mark: number;
  grade: string | null;
  missing_assessments: string[];
  min_lesson_percent: number;
  min_attendance_percent: number;
  eligible: boolean;
}

export interface AcademyDashboard {
  students: number;
  external: number;
  applications_waiting: number;
  requests_waiting: number;
  enrolled: number;
  completed_year: number;
  failed_year: number;
  average_score: number | null;
  average_attendance: number | null;
  to_grade: number;
  by_school: { school: string; enrolled: number; completed: number }[];
  courses: { course: string; enrolled: number; completed: number; failed: number; completion: number | null }[];
  instructors: { instructor_id: string; name: string; kind: string; classes: number; students: number; sessions_held: number; to_grade: number }[];
  certificates_year: number;
  certificates_revoked: number;
  programmes: { programme: string; active: number; completed: number }[];
  payments: Record<string, { validated: number | null; pending: number | null }> | null;
}

export type Balance = Record<string, { charged: number; scholarships: number; paid: number; pending: number; due: number }>;

export interface TakeQuestion {
  id: string;
  kind: (typeof QUESTION_KINDS)[number];
  prompt: string;
  options: { id: string; text: string }[] | null;
  points: number;
}

/** Options typed one per line become [{id: "a", text}, …]; the correct ones are marked with a leading "*". */
export function parseOptions(text: string): { options: { id: string; text: string }[]; correct: string[] } {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10);
  const options: { id: string; text: string }[] = [];
  const correct: string[] = [];
  lines.forEach((line, index) => {
    const id = String.fromCharCode(97 + index);
    const marked = line.startsWith("*");
    options.push({ id, text: (marked ? line.slice(1) : line).trim().slice(0, 300) });
    if (marked) correct.push(id);
  });
  return { options, correct };
}

export function gradeFor(bands: { min: number; label: string }[], score: number | null): string | null {
  if (score === null) return null;
  return [...bands].sort((a, b) => b.min - a.min).find((band) => score >= band.min)?.label ?? null;
}

export type LessonBlock =
  | { kind: "heading" | "paragraph"; text: string }
  | { kind: "verse"; text: string; ref: string | null }
  | { kind: "list" | "reflect" | "remember"; items: string[] };

/**
 * The few signs a teacher may type in a lesson, one per line:
 * "# title", "> verse | reference", "- item", "? question to think about",
 * "! to remember", and **bold** inside a line. Any other line is a paragraph.
 */
export function parseLesson(text: string): LessonBlock[] {
  const blocks: LessonBlock[] = [];
  const item = (kind: "list" | "reflect" | "remember", value: string) => {
    const last = blocks.at(-1);
    if (last && last.kind === kind) last.items.push(value);
    else blocks.push({ kind, items: [value] });
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [, sign, rest] = /^(#{1,3}|>|[-•]|\?|!)\s+(.*)$/.exec(line) ?? [null, "", line];
    if (sign.startsWith("#")) blocks.push({ kind: "heading", text: rest });
    else if (sign === ">") {
      const cut = rest.lastIndexOf("|");
      blocks.push({ kind: "verse", text: (cut < 0 ? rest : rest.slice(0, cut)).trim(), ref: cut < 0 ? null : rest.slice(cut + 1).trim() || null });
    } else if (sign === "?") item("reflect", rest);
    else if (sign === "!") item("remember", rest);
    else if (sign) item("list", rest);
    else blocks.push({ kind: "paragraph", text: rest });
  }
  return blocks;
}

/** Where a student goes next in a course: the first lesson not finished yet, or null once all are. */
export function nextLesson<T extends { id: string }>(lessons: T[], done: ReadonlySet<string>): T | null {
  return lessons.find((lesson) => !done.has(lesson.id)) ?? null;
}

export const percentOf = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);
