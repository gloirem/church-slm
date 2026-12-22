import "server-only";
import { KINDS } from "./model";

/** What the poster reader gives back: every field may be empty. */
export interface PosterReading {
  title: string;
  kind: (typeof KINDS)[number] | "";
  start_date: string;
  end_date: string;
  start_time: string;
  venue: string;
  speakers: string;
  theme: string;
  verse: string;
  verse_ref: string;
  schedule: string;
  invitation: string;
}

/**
 * Reading a poster needs an AI service key, placed by the church in the site's
 * settings (Netlify → Environment variables): GEMINI_API_KEY (Google, free
 * tier) or ANTHROPIC_API_KEY. Without one the button explains how to add it.
 */
export function posterReadingProvider(): "gemini" | "anthropic" | null {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

function prompt(churchName: string, today: string): string {
  return `Tu aides le secrétariat de l'église « ${churchName} » (Kolwezi, RDC). Lis l'affiche d'événement jointe et réponds UNIQUEMENT par un objet JSON avec ces clés :
{"titre":"titre principal de l'événement","type":"une valeur parmi conference, retreat, crusade, concert, seminar, youth, children, wedding, funeral, other","date":"AAAA-MM-JJ du premier jour ou vide","dateFin":"AAAA-MM-JJ du dernier jour si plusieurs jours, sinon vide","heure":"HH:MM ou vide","lieu":"lieu tel qu'écrit, ou vide","orateur":"orateur(s) ou invité(s) tels qu'écrits, ou vide","theme":"thème s'il est indiqué, sinon vide","verset":"citation biblique de l'affiche sans guillemets, sinon vide","verseRef":"référence du verset (ex. Ésaïe 60 :1), sinon vide","horaires":"horaires détaillés, une ligne par créneau au format 'jours | heures', sinon vide","texte":"un texte d'invitation en français, chaleureux, 2 à 4 phrases, qui donne envie de venir, sans inventer d'information absente de l'affiche"}
N'invente rien : laisse vide ce qui n'est pas sur l'affiche. Si l'année n'est pas écrite, prends l'année de la date d'aujourd'hui (ou la suivante si la date est déjà passée). Aujourd'hui : ${today}.`;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+\n/g, "\n").trim().slice(0, max) : "");
const date = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "");
const time = (value: unknown) => {
  const match = typeof value === "string" ? /^(\d{1,2})[:h](\d{2})$/.exec(value.trim()) : null;
  return match && Number(match[1]) < 24 ? `${match[1].padStart(2, "0")}:${match[2]}` : "";
};

/** Keeps only well-formed values from the model's answer. */
export function cleanReading(raw: Record<string, unknown>): PosterReading {
  const kind = typeof raw.type === "string" && (KINDS as readonly string[]).includes(raw.type) ? (raw.type as PosterReading["kind"]) : "";
  const start = date(raw.date);
  const end = date(raw.dateFin);
  return {
    title: text(raw.titre, 160),
    kind,
    start_date: start,
    end_date: end && end > start ? end : "",
    start_time: time(raw.heure),
    venue: text(raw.lieu, 200),
    speakers: text(raw.orateur, 300),
    theme: text(raw.theme, 300),
    verse: text(raw.verset, 500).replace(/^[«"“\s]+|[»"”\s]+$/g, ""),
    verse_ref: text(raw.verseRef, 80),
    schedule: text(raw.horaires, 600),
    invitation: text(raw.texte, 1200),
  };
}

/** The JSON object inside a model's answer (it may come wrapped in a code block). */
export function extractJson(answer: string): Record<string, unknown> | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(answer.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Sends the poster to the configured AI service and returns its reading. */
export async function readPosterWithAi(dataUrl: string, churchName: string): Promise<PosterReading | null> {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const [, mime, data] = match;
  const ask = prompt(churchName, new Date().toISOString().slice(0, 10));
  const provider = posterReadingProvider();
  let answer = "";
  if (provider === "gemini") {
    const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: ask }, { inline_data: { mime_type: mime, data } }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      console.error("[poster] gemini", response.status);
      return null;
    }
    const json = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    answer = json.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  } else if (provider === "anthropic") {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
        max_tokens: 1500,
        messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: mime, data } }, { type: "text", text: ask }] }],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      console.error("[poster] anthropic", response.status);
      return null;
    }
    const json = (await response.json()) as { content?: { type: string; text?: string }[] };
    answer = json.content?.filter((part) => part.type === "text").map((part) => part.text ?? "").join("") ?? "";
  } else {
    return null;
  }
  const raw = extractJson(answer);
  return raw ? cleanReading(raw) : null;
}
