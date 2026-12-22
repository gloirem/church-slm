import "server-only";
import { getTranslations } from "next-intl/server";
import type { PosterLabels } from "./poster-fields";

/** Wording of the poster fields, in the reader's language. */
export async function getPosterLabels(): Promise<PosterLabels> {
  const t = await getTranslations("events.poster");
  const keys = [
    "legend", "help", "pick", "change", "remove", "none", "preparing", "tooBig", "fill", "reading", "filled", "noKey", "failed", "optional",
    "theme", "speakers", "speakersHelp", "verse", "verseRef", "schedule", "scheduleHelp", "invitation", "invitationHelp",
  ] as const;
  return Object.fromEntries(keys.map((key) => [key, t(key)])) as unknown as PosterLabels;
}
