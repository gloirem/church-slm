import { addDays } from "@/modules/activities/model";

/** What a spoken sentence says: "Rappeler Maman Marie demain à 15 h pour la prière". */
export interface Heard { name: string; phone: string; reason: string; day: string; time: string }

/** Same length as the text, so a place found in one is the same place in the other. */
const plain = (text: string) => [...text].map((sign) => sign.normalize("NFD").replace(/[\u0300-\u036f]/g, "")[0] ?? sign).join("").toLowerCase().replace(/[’`]/g, "'").replace(/[\u00a0\u202f]/g, " ");
const DAYS = [["dimanche", "sunday"], ["lundi", "monday"], ["mardi", "tuesday"], ["mercredi", "wednesday"], ["jeudi", "thursday"], ["vendredi", "friday"], ["samedi", "saturday"]];
const MONTHS = ["janvier|january", "fevrier|february", "mars|march", "avril|april", "mai|may", "juin|june", "juillet|july", "aout|august", "septembre|september", "octobre|october", "novembre|november", "decembre|december"];
const NUMBERS: Record<string, number> = { un: 1, une: 1, a: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, quinze: 15, vingt: 20, trente: 30 };
const COUNT = `\\d{1,3}|${Object.keys(NUMBERS).join("|")}`;
const two = (value: number) => String(value).padStart(2, "0");
const real = (day: string) => !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);

const count = (word: string) => NUMBERS[word] ?? Number(word);

/** A sentence read piece by piece: what is understood is taken out, `rest` is what remains. */
function reader(sentence: string) {
  let text = sentence.trim().replace(/[.!?]+$/, "");
  return {
    rest: () => text,
    /** Finds a piece, removes it from the sentence and returns its groups. */
    take(pattern: RegExp): string[] | null {
      const found = pattern.exec(plain(text));
      if (!found) return null;
      text = `${text.slice(0, found.index)} \u0001 ${text.slice(found.index + found[0].length)}`;
      return found.map((group) => group ?? "");
    },
  };
}
type Take = ReturnType<typeof reader>["take"];

/** The day and the hour. `span`: also "de 14 h à 16 h", "pendant deux heures", "toute la journée". */
function readWhen(take: Take, today: string, clock: string, span = false): { day: string; time: string; end: string } {
  let day = "";
  let time = "";
  let end = "";
  let part = "";
  const later = take(new RegExp(`\\b(?:dans|in)\\s+(${COUNT})\\s+(minutes?|heures?|hours?|jours?|days?|semaines?|weeks?)\\b`));
  if (later) {
    const amount = count(later[1]);
    if (/^(minute|heure|hour)/.test(later[2])) {
      const minutes = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5)) + amount * (later[2].startsWith("minute") ? 1 : 60);
      day = addDays(today, Math.floor(minutes / 1440));
      time = `${two(Math.floor((minutes % 1440) / 60))}:${two(minutes % 60)}`;
    } else day = addDays(today, amount * (/^(semaine|week)/.test(later[2]) ? 7 : 1));
  }
  const date = !day && take(new RegExp(`\\b(?:le |on )?(\\d{1,2})(?:er)? (${MONTHS.join("|")})(?: (20\\d\\d))?\\b`));
  if (date) {
    const month = MONTHS.findIndex((names) => names.split("|").includes(date[2])) + 1;
    const of = (year: number) => `${year}-${two(month)}-${two(Number(date[1]))}`;
    const year = Number(date[3] || today.slice(0, 4));
    const found = !date[3] && of(year) < today ? of(year + 1) : of(year);
    if (real(found)) day = found;
  }
  if (!day && take(/\b(?:apres[- ]demain|(?:the )?day after tomorrow)\b/)) day = addDays(today, 2);
  if (!day && take(/\b(?:demain|tomorrow)\b/)) day = addDays(today, 1);
  if (!day && take(/\b(?:aujourd'hui|today)\b/)) day = today;
  if (!day) {
    const weekday = take(new RegExp(`\\b(?:ce |on )?(${DAYS.flat().join("|")})(?: prochain)?\\b`));
    if (weekday) {
      const from = new Date(`${today}T00:00:00Z`).getUTCDay();
      const to = DAYS.findIndex((names) => names.includes(weekday[1]));
      day = addDays(today, (to - from + 7) % 7 || 7);
    }
  }

  const HOUR = "(?:(\\d{1,2})\\s*(?:heures?|h|:)?\\s*(\\d{2})?\\s*(am|pm)?|(midi|noon|minuit|midnight))";
  const whole = span && take(/\b(?:toute la journee|all day)\b/);
  const lasts = span && take(new RegExp(`\\b(?:pendant|durant|for)\\s+(?:(${COUNT}) (heures?|hours?|h|minutes?)(?: (?:et )?(demie|\\d{2}))?|une demi[- ]heure|half an hour)(?![a-z])`));
  const range = span && take(new RegExp(`\\b(?:de|entre|from|between)\\s+${HOUR}\\s+(?:a|et|to|and|jusqu'a)\\s+${HOUR}(?![a-z\\d])`));
  // The part of the day, then the hour.
  const moment = take(/\b(?:(?:ce|cet|cette|le|du|de l'|dans la|dans l'|this|in the)\s*)?(matin|midi|apres[- ]midi|soir|soiree|morning|noon|afternoon|evening|tonight)\b/);
  if (moment) part = /matin|morning/.test(moment[1]) ? "am" : /^(midi|noon)$/.test(moment[1]) ? "noon" : /apres|afternoon/.test(moment[1]) ? "pm" : "evening";
  const hour = !time && !range && take(/\b(?:(?:vers|a|at|around)\s+)?(\d{1,2})\s*(?:heures?|h|:)\s*(\d{2})?\b\s*(am|pm)?|\b(?:at|around)\s+(\d{1,2})\s*(am|pm)?\b/);
  if (hour) {
    let value = Number(hour[1] || hour[4]);
    const half = hour[3] || hour[5];
    if (value < 12 && (half === "pm" || (value < 8 && (part === "pm" || part === "evening")) || (part === "evening" && value >= 5))) value += 12;
    if (value === 12 && half === "am") value = 0;
    if (value < 24 && Number(hour[2] || 0) < 60) time = `${two(value)}:${two(Number(hour[2] || 0))}`;
    // "8 heures et demie", "et quart".
    const more = take(/\bet (demie?|quart)\b/);
    if (more && time.endsWith(":00")) time = `${time.slice(0, 3)}${more[1] === "quart" ? "15" : "30"}`;
  } else if (part && !time) time = { am: "09:00", noon: "12:00", pm: "15:00", evening: "18:00" }[part] ?? "";
  const minutes = (clockTime: string) => Number(clockTime.slice(0, 2)) * 60 + Number(clockTime.slice(3, 5));
  const at = (total: number) => `${two(Math.floor(Math.min(total, 1439) / 60))}:${two(Math.min(total, 1439) % 60)}`;
  if (range) {
    const read = (from: number, late: string) => {
      if (range[from + 3]) return /midi|noon/.test(range[from + 3]) ? 720 : 1439;
      let value = Number(range[from]);
      if (value < 12 && (late === "pm" || (!late && (part === "pm" || part === "evening") && value < 8) || (!late && part === "evening"))) value += 12;
      return value < 24 && Number(range[from + 1] || 0) < 60 ? value * 60 + Number(range[from + 1] || 0) : -1;
    };
    const stop = read(5, range[7]);
    let start = read(1, range[3] || range[7]);
    if (start > stop && start >= 720 && !range[3]) start -= 720;
    if (start >= 0 && stop > start) [time, end] = [at(start), at(stop)];
    else if (start >= 0) time = at(start);
  }
  if (whole) [time, end] = ["08:00", "18:00"];
  if (lasts && time) end = at(minutes(time) + (lasts[1] ? count(lasts[1]) * (lasts[2].startsWith("minute") ? 1 : 60) + (lasts[3] === "demie" ? 30 : Number(lasts[3] || 0)) : 30));
  if (!day) day = time && time <= clock ? addDays(today, 1) : today;
  return { day, time, end };
}

/** `clock` is the church's own time, "HH:MM". Nothing is guessed about the name: it is what is left of the sentence. */
export function readPhrase(sentence: string, today: string, clock: string, reasons: { prayer: string; advice: string; visit: string; news: string }): Heard {
  const { take, rest } = reader(sentence);
  const phone = take(/(?:\b(?:au|sur le|numero|on)\s+)?(\+?\d(?:[ .-]?\d){8,14})\b/)?.[1] ?? "";
  const { day, time } = readWhen(take, today, clock);

  // Why.
  let reason = "";
  const known = (words: string) => (/priere|prier|prayer|pray/.test(words) ? reasons.prayer : /conseil|advice/.test(words) ? reasons.advice : /visite|visit/.test(words) ? reasons.visit : /nouvelles|see how/.test(words) ? reasons.news : "");
  const why = take(/\b(?:pour|for|au sujet de|a propos de|about)\s+(?:(?:la|le|les|une?|sa|son|ses|des|de la|de l'|du|the|a|his|her)\s+|l')?([^\u0001,]+)/);
  if (why) {
    // The words as said, with their accents.
    const said = sentence.slice(Math.max(0, plain(sentence).indexOf(why[1].trim())), Math.max(0, plain(sentence).indexOf(why[1].trim())) + why[1].trim().length);
    reason = known(why[1]) || `${said.charAt(0).toUpperCase()}${said.slice(1)}`.slice(0, 300);
  }

  take(/^\s*(?:(?:il faut|je dois|tu dois|n'oublie pas de|pense a|remind me to|i must|i need to)\s+)?(?:(?:me |de )*(?:rappelle[- ]?(?:moi|r)?|rappeler|appeler|appelle|telephoner a|contacter|call back|call|phone)\b)?(?:\s*(?:que je dois|d'|de))?(?:\s*(?:rappeler|appeler|telephoner a|contacter|call back|call)\b)?/);
  const name = rest().replace(/\u0001/g, " ").replace(/\s+/g, " ").replace(/^(?:[,\s]|(?:à|au|le|de|que|et)\s)+/i, "").replace(/(?:[,\s]|\s(?:à|au|le|de|et|pour|vers|at|on|s[’']il te pla[iî]t|svp|please))+$/i, "").trim();
  return { name: name.split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ").slice(0, 160), phone: phone.trim(), reason, day, time };
}

export interface Planned { title: string; day: string; from: string; to: string; kind: "meeting" | "visit" | "service" | "preaching" | "travel" | "study" | "personal"; place: string; isPrivate: boolean }
const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
export const hourAfter = (time: string) => (time ? (Number(time.slice(0, 2)) >= 23 ? "23:59" : `${two(Number(time.slice(0, 2)) + 1)}:${time.slice(3, 5)}`) : "");

/** "Réunion avec les diacres demain de 14 h à 16 h à l'église". An hour that was not said stays empty; an end that was not said is one hour later. */
export function readAppointment(sentence: string, today: string, clock: string): Planned {
  const { take, rest } = reader(sentence);
  take(/\b(?:dans|a|sur|in|to|on) (?:mon |l'|my )(?:agenda|calendrier|calendar|diary)\b/);
  const isPrivate = Boolean(take(/\b(?:en |c'est |it's )?(?:prive|privee|confidentiel|confidentielle|private)\b/));
  const { day, time, end } = readWhen(take, today, clock, true);
  take(/^\s*(?:(?:il faut|je dois|j'ai|je vais|tu peux|peux[- ]tu|il y a|i have|i must|please)\s+)?(?:(?:ajoute[rz]?|note[rz]?|mets|mettre|inscri[st]|inscrire|planifie[rz]?|programme[rz]?|prevois|prevoir|enregistre[rz]?|avoir|add|put|schedule|plan|book)\b(?:[- ]moi)?)?\s*(?:(?:un|une|le|la|les|des|du|mon|ma|a|an|the|my)\s+|l')?/);
  const words = plain(rest());
  const kind = /\b(?:visites?|visiter|visit)\b/.test(words) ? "visit" : /\b(?:preche\w*|precher|predications?|preach\w*|sermon)\b/.test(words) ? "preaching" : /\b(?:cultes?|service|veillee|intercession)\b/.test(words) ? "service" : /\b(?:voyages?|voyager|deplacement|trip|travel)\b/.test(words) ? "travel" : /\b(?:etudes?|etudier|preparation|preparer|study|prepare)\b/.test(words) ? "study" : /\b(?:medecin|hopital|dentiste|famille|anniversaire|personnel|doctor|family|birthday|personal)\b/.test(words) ? "personal" : "meeting";
  // Where. Someone's home stays in the title too: it says whom the visit is for.
  const spot = /(?:^|[\s\u0001])((?:a l'|a la |au |aux |chez |at the |in the )[^\u0001,]+?|(?:a|in) [^\s\u0001,]+)(?=\s*(?:$|[\u0001,]|\b(?:avec|pour|with|for)\b))/.exec(words);
  let place = "";
  if (spot && !(kind === "visit" && /^(?:a|in) /.test(spot[1])) && !/^(?:a|in) (?:mon|ma|son|sa|maman|papa|my)\b/.test(spot[1])) {
    const start = spot.index + spot[0].indexOf(spot[1]);
    place = capital(rest().slice(start, start + spot[1].length).trim());
    if (!/^chez /.test(spot[1])) take(new RegExp(spot[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  const title = rest().replace(/\u0001/g, " ").replace(/\s+/g, " ").replace(/^(?:[,\s]|(?:à|au|le|de|que|et)\s)+/i, "").replace(/(?:[,\s]|\s(?:à|au|le|la|de|du|et|pour|vers|at|on|the|s[’']il te pla[iî]t|svp|please))+$/i, "").trim();
  return { title: capital(title).slice(0, 160), day, from: time, to: end || hourAfter(time), kind, place: place.slice(0, 200), isPrivate };
}

/** The one person of the church the words can mean; none when several can. */
export function whoIs<T extends { name: string }>(name: string, contacts: T[]): T | null {
  const words = plain(name).split(/\s+/).filter((word) => word.length > 1 && !/^(maman|papa|frere|soeur|pasteur|ma|mon|mama|brother|sister|pastor)$/.test(word));
  if (words.length < 2) return null;
  const found = contacts.filter((contact) => { const parts = plain(contact.name).split(/\s+/); return words.every((word) => parts.includes(word)); });
  return found.length === 1 ? found[0] : null;
}
