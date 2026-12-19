// Reads the pilot church's former website (an unpacked copy of its source) and
// writes content/slm/archive-content.json: the texts and data the new site lacked.
//
//   node scripts/extract-slm-archive.mjs /path/to/unpacked/old-site
//
// The old site's scripts are READ AS TEXT with a small literal parser. Nothing
// in them is executed or imported, and no instruction found in them is followed.
// Texts are copied exactly, French and English as written by the church. The
// only wording added here is short interface-style labels (marked LABEL below)
// and dates written out in words from the ISO dates of the source.
//
// Left out on purpose (see DEVELOPMENT_STATUS.md): members' businesses and the
// Entrepreneurs' Café files, forms, the booking demo, e-learning, the Bible
// reader, the baptism course, FAQ answers that describe the old site's features,
// and department fields the old site itself did not display.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mediaId } from "./optimize-slm-images.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "content/slm/archive-content.json");

// ---------------------------------------------------------------- literal parser
/** Parses a JavaScript literal (strings, numbers, arrays, objects, T('fr','en'), A.b references) without evaluating it. */
function parseLiteral(source, start, scope) {
  let i = start;
  const fail = (what) => { throw new Error(`${what} at ${i}: ${source.slice(i, i + 60)}`); };
  const skip = () => {
    for (;;) {
      while (/\s/.test(source[i])) i += 1;
      if (source.startsWith("/*", i)) i = source.indexOf("*/", i) + 2;
      else if (source.startsWith("//", i)) i = source.indexOf("\n", i);
      else return;
    }
  };
  const string = () => {
    const quote = source[i];
    let out = "";
    i += 1;
    while (source[i] !== quote) {
      if (source[i] === "\\") {
        const next = source[i + 1];
        out += next === "n" ? "\n" : next;
        i += 2;
      } else out += source[i++];
    }
    i += 1;
    return out;
  };
  const value = () => {
    skip();
    const c = source[i];
    if (c === "'" || c === '"') return string();
    if (c === "[") {
      i += 1;
      const items = [];
      for (;;) {
        skip();
        if (source[i] === "]") { i += 1; return items; }
        items.push(value());
        skip();
        if (source[i] === ",") i += 1;
      }
    }
    if (c === "{") {
      i += 1;
      const object = {};
      for (;;) {
        skip();
        if (source[i] === "}") { i += 1; return object; }
        let key;
        if (source[i] === "'" || source[i] === '"') key = string();
        else { const m = /^[A-Za-z_$][\w$]*/.exec(source.slice(i, i + 80)) ?? fail("key"); key = m[0]; i += key.length; }
        skip();
        if (source[i] !== ":") fail("colon");
        i += 1;
        object[key] = value();
        skip();
        if (source[i] === ",") i += 1;
      }
    }
    const number = /^-?\d+(\.\d+)?/.exec(source.slice(i, i + 30));
    if (number) { i += number[0].length; return Number(number[0]); }
    const word = /^[A-Za-z_$][\w$.]*/.exec(source.slice(i, i + 80)) ?? fail("value");
    i += word[0].length;
    if (word[0] === "true") return true;
    if (word[0] === "false") return false;
    if (word[0] === "null") return null;
    if (word[0] === "T") {
      skip();
      if (source[i] !== "(") fail("T(");
      i += 1;
      const fr = value(); skip(); i += 1; const en = value(); skip();
      if (source[i] !== ")") fail("T)");
      i += 1;
      return { fr, en };
    }
    const [root, ...path] = word[0].split(".");
    if (!(root in scope)) fail(`unknown reference ${word[0]}`);
    return path.reduce((current, key) => current[key], scope[root]);
  };
  return value();
}

function constant(source, name, scope = {}) {
  const at = source.search(new RegExp(`^const ${name} = `, "m"));
  if (at < 0) throw new Error(`const ${name} not found`);
  return parseLiteral(source, source.indexOf("=", at) + 1, scope);
}

/** The French/English pair whose French text starts with `prefix`: two adjacent string literals. */
function pair(source, prefix) {
  const at = source.indexOf(`'${prefix}`);
  if (at < 0) throw new Error(`text not found: ${prefix}`);
  const readString = (from) => {
    const quote = source[from];
    let out = "";
    let i = from + 1;
    while (source[i] !== quote) {
      if (source[i] === "\\") { out += source[i + 1]; i += 2; } else out += source[i++];
    }
    return [out, i + 1];
  };
  const [fr, afterFr] = readString(at);
  const next = /^\s*,\s*(?=['"])/.exec(source.slice(afterFr, afterFr + 20));
  if (!next) throw new Error(`no English text after: ${prefix}`);
  const [en] = readString(afterFr + next[0].length);
  return { fr, en };
}

// ---------------------------------------------------------------- helpers
const plain = (text) => text.replace(/<[^>]+>/g, "");
const both = (fn) => ({ fr: fn("fr"), en: fn("en") });
const map2 = (value, fn) => ({ fr: fn(value.fr), en: fn(value.en) });
const media = (key) => mediaId(key);
const slugify = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const longDate = (iso, locale, weekday = false) =>
  new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", ...(weekday ? { weekday: "long" } : {}) })
    .format(new Date(`${iso}T00:00:00Z`));
const firstSentence = (text) => text.slice(0, text.indexOf(". ") + 1);
const list = (items) => items.map((item) => `- ${item}`).join("\n");
const titled = (pairs, locale) => list(pairs.map(([title, text]) => `**${plain(title[locale])}**${text[locale] ? ` — ${text[locale]}` : ""}`));
const quote = (verse, reference) => `> ${verse}\n>\n> — ${reference}`;

function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: node scripts/extract-slm-archive.mjs /path/to/unpacked/old-site");
  const read = (file) => readFileSync(resolve(dir, file), "utf8");
  const data = read("js/data.js");
  const deps = read("js/departements.js");
  const views = read("js/views.js");

  const CH = constant(data, "CH");
  const WEEK = constant(data, "WEEK");
  const TOPICS = constant(data, "TOPICS");
  const SERIES = constant(data, "SERIES");
  const SPEAKER = constant(data, "SPEAKER");
  const SERMONS = constant(data, "SERMONS", { CH });
  const EVENTS = constant(data, "EVENTS", { CH });
  const GIVE = constant(data, "GIVE");
  const OUTLINES = constant(data, "OUTLINES");
  const ARMOUR = constant(data, "ARMOUR");
  const NURU = constant(data, "NURU");
  const ALBUMS = constant(data, "ALBUMS");
  const PLAN_CAT = constant(deps, "PLAN_CAT");
  const DEPS = constant(deps, "DEPS");
  const BELIEFS = constant(views, "BELIEFS");
  const ADDR = constant(views, "ADDR");

  // ---- weekly gatherings (the two broadcast Sunday services are already in site-content.json)
  const gatherings = WEEK.filter((row) => !row.main).flatMap((row) =>
    row.days.map((weekday) => ({ weekday, start: row.s, end: row.e, label: { fr: row.fr, en: row.en } })),
  );

  // ---- messages
  const series = SERIES.map((row) => ({ id: row.id, slug: slugify(row.fr), title: { fr: row.fr, en: row.en } }));
  const sermons = SERMONS.map((row) => {
    const issue = row.notes.slice(-2);
    const outline = OUTLINES[row.id] ?? [];
    const description = both((l) => {
      const k = l === "fr" ? 0 : 1;
      const parts = [
        `**${row.part[l]}.** ${l === "fr" ? row.dfr : row.den}`,
        `## ${l === "fr" ? "Plan du message" : "Message outline"}`,
        outline.map((p, n) => `${n + 1}. **${p[k]}**${p[k + 2] ? ` — ${p[k + 2]}` : ""}`).join("\n"),
      ];
      if (row.id === "batailles-3") {
        parts.push(
          `## ${l === "fr" ? "Les six armes de Dieu" : "The six weapons of God"}`,
          list(ARMOUR.map((a) => (l === "fr" ? `**${a[0]} ${a[1]}** — ${a[4]} Éphésiens 6 : ${a[6]}` : `**${a[2]} ${a[3]}** — ${a[5]} Ephesians 6:${a[6]}`))),
        );
      }
      parts.push(
        l === "fr"
          ? `Ce plan reprend les grandes lignes du message. L’enseignement complet, avec les versets, les questions de réflexion et la prière, se trouve dans NURU n° ${issue}.`
          : `This outline gives the main lines of the message. The full teaching, with the verses, questions for reflection and prayer, is in NURU No. ${issue}.`,
      );
      return parts.join("\n\n");
    });
    return {
      slug: slugify(row.fr),
      series: series.find((item) => item.id === row.series).slug,
      title: { fr: row.fr, en: row.en },
      speaker_name: SPEAKER,
      // The source gives only a month for one message: no day is invented.
      preached_on: /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null,
      description,
      video_url: row.watch,
      // `topics` is a single-language column: the French names, as the church wrote them.
      topics: row.topics.map((id) => TOPICS.find((topic) => topic.id === id).fr),
      scripture_refs: row.id === "batailles-3" ? ["Éphésiens 6 : 14-17"] : [],
      thumbnail: row.series === "batailles" ? media("gallery-preach") : null,
    };
  });

  // ---- events
  const events = EVENTS.map((row) => {
    const first = row.sessions[0];
    const last = row.sessions[row.sessions.length - 1];
    const description = both((l) => {
      const fr = l === "fr";
      const parts = [`**${row.kind[l]}.** ${fr ? row.tfr : row.ten}`];
      if (row.vfr) parts.push(quote(fr ? row.vfr : row.ven, row.vref[l]));
      parts.push(row.when[l]);
      parts.push(
        `## ${row.speakers.length > 1 ? (fr ? "Orateurs" : "Speakers") : fr ? "Orateur" : "Speaker"}`,
        list(row.speakers.map((speaker) => `**${speaker.name}** — ${speaker.role[l]}`)),
        `## ${fr ? "Participation" : "Who can come"}`,
        row.open[l],
      );
      return parts.join("\n\n");
    });
    return {
      slug: slugify(row.fr),
      title: { fr: row.fr, en: row.en },
      description,
      venue: ADDR.fr,
      starts_at: `${first.d}T${first.s}:00+02:00`,
      ends_at: `${last.d}T${last.e}:00+02:00`,
      is_all_day: false,
      image: media(`event-${row.id}`),
    };
  });

  // ---- departments: card data in the homepage section, full text as one published page each
  const IMAGE_OF = { "ecole-du-dimanche": null }; // its photo could not be told apart from stock imagery
  const departmentImage = (id) => (id in IMAGE_OF ? IMAGE_OF[id] : media(`dept-${id}`));
  const childSafety = pair(views.includes("Au moins deux moniteurs") ? views : read("js/v7.js"), "Au moins deux moniteurs");
  const departmentPages = DEPS.map((d) => {
    const body = both((l) => {
      const fr = l === "fr";
      const parts = [quote(d.verse[1][l], d.verse[0][l]), `**${d.kind[l]}** · ${d.when[l]}`];
      const section = (title, text) => { if (text) parts.push(`## ${plain(title)}`, text); };
      section(fr ? "Notre vision" : "Our vision", d.vision?.[l]);
      section(fr ? "Notre mission" : "Our mission", d.mission?.[l]);
      section(fr ? "Pourquoi ce département" : "Why this ministry", d.why?.map((p) => p[l]).join("\n\n"));
      section(d.pilTitle ? d.pilTitle[l] : fr ? "Ce que nous faisons" : "What we do", titled(d.pillars, l));
      if (d.axes) parts.push(titled(d.axes, l));
      if (d.steps) section(fr ? "Comment ça se passe" : "How it works", d.steps.map(([t, x], n) => `${n + 1}. **${t[l]}** — ${x[l]}`).join("\n"));
      if (d.activities) section(fr ? "Nos activités" : "Our activities", titled(d.activities, l));
      if (d.goals) section(fr ? "Ce que nous voulons voir" : "What we want to see", list(d.goals.map((g) => g[l])));
      if (d.who) section(fr ? "Pour qui ?" : "Who is it for?", list(d.who.map((w) => w[l])));
      if (d.themes) section(d.themesTitle[l], titled(d.themes, l));
      if (d.care) section(fr ? "Couples en difficulté" : "Couples in difficulty", d.care[l]);
      if (d.id === "ecole-du-dimanche") section(fr ? "Sécurité des enfants" : "Children’s safety", childSafety[l]);
      if (d.prog || d.plan) {
        const lines = [];
        if (d.planNote) lines.push(d.planNote[l]);
        if (d.prog) lines.push(titled(d.prog, l));
        if (d.plan) {
          lines.push(
            list(
              d.plan.map(([date, category, tfr, ten, reference]) =>
                `**${longDate(date, l)}** · ${fr ? category : (PLAN_CAT[category] ?? category)} — ${fr ? tfr : ten}${reference ? ` (${reference})` : ""}`,
              ),
            ),
          );
        }
        section(d.planTitle ? d.planTitle[l] : fr ? "Nos rencontres" : "Our gatherings", lines.join("\n\n"));
      }
      return parts.join("\n\n");
    });
    return { slug: d.id, title: d.name, excerpt: d.lead, body, image: departmentImage(d.id) };
  });

  const departmentItems = DEPS.map((d) => ({
    name: d.name,
    text: d.short,
    kind: d.kind,
    when: d.when,
    page: d.id,
    image: departmentImage(d.id) ?? "",
  }));

  // ---- giving (information only) and appointments
  const giveVerse = pair(views, "« Que chacun donne comme il l’a résolu");
  const giveNote = pair(views, "Le paiement en ligne sécurisé");
  const splitVerse = (text) => { const at = text.lastIndexOf("» ") >= 0 ? text.lastIndexOf("» ") + 1 : text.lastIndexOf("” ") + 1; return [text.slice(0, at), text.slice(at + 1)]; };
  const phoneLink = `[${CH.phone}](tel:+${CH.wa})`;
  const waLink = `[WhatsApp](https://wa.me/${CH.wa})`;
  const giving = {
    slug: "giving",
    title: { fr: pair(views, "Faire un don").fr, en: "Giving" }, // LABEL (en): the source says "Give online"; nothing is collected online here
    excerpt: map2(pair(views, "Donner avec <em>joie.</em>"), plain),
    body: both((l) => {
      const fr = l === "fr";
      return [
        quote(...splitVerse(giveVerse[l])),
        `## ${pair(views, "À quoi destinez-vous ce don ?")[l]}`,
        list(GIVE.cats.map((category) => category[l])),
        `## ${fr ? "Comment donner" : "How to give"}`, // LABEL
        giveNote[l],
        `${fr ? "Secrétariat de l’église :" : "Church office:"} ${phoneLink} · ${waLink}`, // LABEL
      ].join("\n\n");
    }),
    image: null,
  };
  const rdvIntro = pair(views, "Le Pasteur Jacques Cremer et la Pasteure Flore Cremer reçoivent");
  const rdvLength = pair(views, "Chaque entretien dure de 10 à 20 minutes.");
  const motif = views.slice(views.indexOf('id="rdv-motif"'));
  const rdvReasons = [...motif.slice(0, motif.indexOf("</select>")).matchAll(/<option value="[a-z]+" data-fr="([^"]+)" data-en="([^"]+)"><\/option>/g)].map((m) => ({ fr: m[1], en: m[2] }));
  const appointment = {
    slug: "appointment",
    title: pair(views, "Rendez-vous avec un pasteur"),
    excerpt: map2(rdvIntro, firstSentence),
    body: both((l) => {
      const fr = l === "fr";
      return [
        firstSentence(`${rdvLength[l]} `),
        `## ${pair(views, "Objet du rendez-vous")[l]}`,
        list(rdvReasons.map((reason) => reason[l])),
        `## ${fr ? "Demander un rendez-vous" : "Request an appointment"}`, // LABEL
        fr // LABEL: the old site's booking form was a demonstration; requests go through the contact page here
          ? `Écrivez-nous depuis la [page Contact](/fr/contact) ou appelez le ${phoneLink}. Le secrétariat vous confirmera le rendez-vous.`
          : `Write to us from the [Contact page](/en/contact) or call ${phoneLink}. The church office will confirm your appointment.`,
      ].join("\n\n");
    }),
    image: media("pastors"),
  };

  // ---- sections
  const PHOTO_KEY = { preach: "gallery-preach", hero: "hero", crowd: "dept-jeunesse", hands: "gallery-hands", bowed: "dept-intercession", worship: "gallery-worship", "raised-hand": "gallery-raised-hand", "open-hands": "gallery-open-hands", praying: "gallery-praying", gathered: "gallery-gathered", pastors: "pastors", "pastor-2": "pastor-jacques" };
  const gallery = {
    headline: map2(pair(views, "Nos moments <em>en images.</em>"), plain),
    intro: map2(pair(views, "La semaine de prière, les cultes et le couple pastoral."), firstSentence),
    albums: ALBUMS.map((album) => ({
      id: album.id,
      title: { fr: album.fr, en: album.en },
      subtitle: { fr: album.sfr, en: album.sen },
      // Posters are left out of the gallery: they illustrate their events.
      photos: album.photos.filter(([file]) => file in PHOTO_KEY).map(([file, fr, en]) => ({ image: media(PHOTO_KEY[file]), caption: { fr, en } })),
    })),
  };

  const aboutPage = {
    headline: map2(pair(views, "Une famille appelée à <em>briller.</em>"), plain),
    intro: pair(views, "Salt and Light Ministries est une église de Kolwezi, en République démocratique du Congo"),
    image: media("pastors"),
    who: { eyebrow: pair(views, "Qui sommes-nous"), headline: map2(pair(views, "Chacun a sa place dans la <em>vigne.</em>"), plain), text: pair(views, "Nous croyons que Dieu n’a pas sauvé ses enfants") },
    story: { eyebrow: pair(views, "Notre histoire"), text: pair(views, "Notre histoire s’écrit à Kolwezi") },
    covenant: { eyebrow: pair(views, "Notre alliance"), verse: pair(views, "« Lorsqu’ils traversent la vallée de Baca"), reference: pair(views, "Psaume 84 : 7") },
    beliefs: {
      eyebrow: pair(views, "Ce que nous croyons"),
      headline: map2(pair(views, "Une foi fondée sur la <em>Parole.</em>"), plain),
      items: BELIEFS.map((b) => ({ title: { fr: b[0], en: b[1] }, text: { fr: b[2], en: b[3] }, reference: { fr: b[4], en: b[5] } })),
    },
    values: {
      eyebrow: pair(views, "Nos valeurs"),
      headline: map2(pair(views, "La sanctification. L’amour. <em>Le service.</em>"), plain),
      items: [
        { title: pair(views, "La sanctification', 'Holiness')}</h3>".slice(0, 16)), text: pair(views, "Une vie qui honore Dieu") },
        { title: pair(views, "L’amour', 'Love')}</h3>".slice(0, 7)), text: pair(views, "Chaque foyer est connu") },
        { title: pair(views, "Le service', 'Service')}</h3>".slice(0, 10)), text: pair(views, "Chacun trouve sa place et sert.") },
      ],
    },
    leadership: {
      eyebrow: pair(views, "Pasteurs et responsables"),
      headline: map2(pair(views, "Pasteurs Jacques et Flore <em>Cremer</em>"), plain),
      text: pair(views, "Les pasteurs Jacques et Flore Cremer conduisent Salt and Light Ministries."),
      image: media("pastor-jacques"),
    },
  };

  const magazineIssues = NURU.map((issue) => ({
    number: Number(issue.n),
    date: "2026-11", // "Novembre 2026" in the source
    title: { fr: issue.fr, en: issue.en },
    subtitle: { fr: issue.sfr, en: issue.sen },
    summary: issue.from,
    image: media(`nuru-${issue.n}`),
  }));
  if (!NURU.every((issue) => issue.date.fr === "Novembre 2026")) throw new Error("NURU dates changed: review the date mapping");

  const output = {
    _source:
      "GENERATED by scripts/extract-slm-archive.mjs from the source of the church's former website (slmkzi.netlify.app), supplied by the owner in December 2026. Texts are copied exactly; see the script for the few interface labels added.",
    links: { maps: CH.maps, youtube_live: CH.live, series_video: CH.seriesVideo },
    images: { logo: media("logo"), hero: media("hero-crowd") },
    // Crimson: `--crimson` in the former site's stylesheet (the letters of the logo). Gold: the accent of the
    // public theme chosen by the owner (docs/public-site-design.md); it is the gold of the church's own posters.
    brand: { primary: "#A61C33", accent: "#CFA665" },
    gatherings,
    series: series.map(({ slug, title }) => ({ slug, title })),
    sermons,
    events,
    pages: [...departmentPages, giving, appointment],
    sections: {
      departments_items: departmentItems,
      magazine: { issues: magazineIssues, note: pair(views, "Le numéro complet, avec les versets") },
      about_page: aboutPage,
      gallery,
      // Look of the public site: theme, and which photograph leads each section and page header.
      appearance: {
        theme: "cinematic",
        photos: {
          vision: media("feature-prayer"),
          mission: media("feature-bible"),
          band: media("band-worship"),
          message: media("gallery-preach"),
          closing: media("band-stage"),
        },
        headers: {
          about: media("band-about"),
          leadership: media("band-about"),
          ministries: media("band-worship"),
          sermons: media("gallery-preach"),
          live: media("gallery-preach"),
          events: media("dept-evangelisation"),
          news: media("dept-evangelisation"),
          gallery: media("band-stage"),
          giving: media("gallery-open-hands"),
          visit: media("hero-crowd"),
          contact: media("gallery-gathered"),
        },
      },
    },
  };
  writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Wrote ${OUTPUT}: ${gatherings.length} gatherings, ${series.length} series, ${sermons.length} messages, ${events.length} events, ${output.pages.length} pages`);
}

main();
