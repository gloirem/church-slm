// Optimises the pilot church's photos into public/churches/slm/ and writes the
// manifest content/slm/media.json (file, size, dimensions, bilingual alt text).
//
//   node scripts/optimize-slm-images.mjs /path/to/unpacked/old-site
//
// The originals stay OUTSIDE the repository: only the WebP files written here
// are committed. INTERIM arrangement until Supabase Storage is live (see
// DEVELOPMENT_STATUS.md): each manifest entry also carries the storage path the
// file will take in the public bucket.
//
// `sharp` is the copy Next.js installs for its image optimiser.
// The source folder is read as data only: nothing in it is executed.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = resolve(ROOT, "public/churches/slm");
const MANIFEST = resolve(ROOT, "content/slm/media.json");
const PUBLIC_BASE = "/churches/slm";

/** Stable UUID-shaped id from a key, so the file source and the database share ids. */
export function mediaId(key) {
  const h = createHash("sha1").update(`church-platform:slm:media:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// kind → [maximum width, maximum height, byte budget]. The image is scaled to fit inside the box, never cropped.
const KINDS = {
  logo: [280, 280, 30_000],
  hero: [1400, 1000, 150_000],
  // Full-bleed photographs behind page headers and section bands (public theme "cinematic").
  band: [1400, 1000, 130_000],
  portrait: [800, 1000, 70_000],
  // Photo-led cards: the stored file is the largest size served; next/image scales it down per screen.
  card: [800, 800, 60_000],
  cover: [600, 900, 40_000],
  gallery: [960, 960, 60_000],
  poster: [600, 800, 55_000],
};

/**
 * What is used, and what each photo visibly shows. People are named only where
 * the church's own site names them for that photo (its captions and alt texts).
 */
const IMAGES = [
  { key: "logo", from: "img/logo.png", kind: "logo",
    alt: { fr: "Logo de Salt and Light Ministries : les lettres SLM, une Bible ouverte, un globe et une colombe", en: "Salt and Light Ministries logo: the letters SLM, an open Bible, a globe and a dove" } },
  { key: "hero", from: "img/hero.jpg", kind: "hero",
    alt: { fr: "Adoration pendant la semaine de prière : dans l’assemblée debout, un homme chante une main levée, une femme à ses côtés lève les deux mains (photo en noir et blanc)", en: "Worship during the week of prayer: in the standing congregation a man sings with one hand raised, a woman beside him lifts both hands (black-and-white photo)" } },
  { key: "hero-crowd", from: "img/crowd.jpg", kind: "hero",
    alt: { fr: "L’assemblée assise, attentive, pendant un culte", en: "The congregation seated and attentive during a service" } },
  { key: "band-worship", from: "img/d/wol-louange.jpg", kind: "band",
    alt: { fr: "Des femmes chantent sur l’estrade, micro en main, les yeux fermés et les mains levées", en: "Women sing on the platform, microphones in hand, eyes closed and hands raised" } },
  { key: "band-about", from: "img/d/chorale-30aout.jpg", kind: "band",
    alt: { fr: "Dans l’assemblée debout, un homme chante une main levée, une femme à ses côtés lève la main", en: "In the standing congregation a man sings with one hand raised, a woman beside him lifts her hand" } },
  { key: "band-stage", from: "img/d/evang-distribution.jpg", kind: "band",
    alt: { fr: "Sur une estrade en plein air, de nuit, sous les projecteurs, un homme se penche vers les mains tendues de la foule", en: "On an open-air stage at night, under the spotlights, a man bends towards the outstretched hands of the crowd" } },
  { key: "feature-prayer", from: "img/d/wol-priere.jpg", kind: "gallery",
    alt: { fr: "Une femme en robe rouge brodée prie les yeux fermés", en: "A woman in an embroidered red dress prays with her eyes closed" } },
  { key: "feature-bible", from: "img/d/bapteme-bible.jpg", kind: "gallery",
    alt: { fr: "Vue de dessus : une personne assise suit la lecture dans une Bible ouverte (photo en noir et blanc)", en: "Seen from above: a seated person follows the reading in an open Bible (black-and-white photo)" } },
  { key: "pastors", from: "img/pastors.jpg", kind: "portrait",
    alt: { fr: "Les pasteurs Jacques et Flore Cremer : lui debout en costume gris-bleu, elle assise dans un fauteuil, en robe blanche", en: "Pastors Jacques and Flore Cremer: he stands in a grey-blue suit, she sits in an armchair in a white dress" } },
  { key: "pastor-jacques", from: "img/pastor-2.jpg", kind: "gallery",
    alt: { fr: "Le pasteur Jacques Cremer, debout, en costume sombre et cravate violette", en: "Pastor Jacques Cremer standing, in a dark suit and purple tie" } },

  { key: "dept-men-of-impact", from: "img/d/moi-priere-hommes.jpg", kind: "card",
    alt: { fr: "Deux hommes prient ensemble, têtes inclinées l’une vers l’autre, l’un la main sur la poitrine", en: "Two men pray together, heads bowed towards each other, one with a hand on his chest" } },
  { key: "dept-women-of-light", from: "img/d/wol-louange.jpg", kind: "card",
    alt: { fr: "Des femmes chantent sur l’estrade, micro en main, les yeux fermés et les mains levées", en: "Women sing on the platform, microphones in hand, eyes closed and hands raised" } },
  { key: "dept-jeunesse", from: "img/crowd.jpg", kind: "card",
    alt: { fr: "L’assemblée assise, attentive, à l’écoute de la Parole", en: "The congregation seated and attentive, listening to the Word" } },
  { key: "dept-mariage-famille", from: "img/d/couple-priere.jpg", kind: "card",
    alt: { fr: "Un homme et une femme prient côte à côte, les yeux fermés", en: "A man and a woman pray side by side, eyes closed" } },
  { key: "dept-intercession", from: "img/bowed.jpg", kind: "card",
    alt: { fr: "Des fidèles prient à genoux, front contre le sol ; d’autres se tiennent debout, mains jointes", en: "Worshippers pray on their knees, foreheads to the floor; others stand with hands clasped" } },
  { key: "dept-action-sociale", from: "img/d/evang-distribution.jpg", kind: "card",
    alt: { fr: "Sur une estrade en plein air, de nuit, un homme se penche vers les mains tendues de la foule", en: "On an open-air stage at night, a man bends towards the outstretched hands of the crowd" } },
  { key: "dept-evangelisation", from: "img/d/evang-priere.jpg", kind: "card",
    alt: { fr: "Une foule en plein air, de nuit, prie les mains levées", en: "An open-air crowd at night prays with hands raised" } },
  { key: "dept-louange", from: "img/d/louange-chantre.jpg", kind: "card",
    alt: { fr: "Un chantre en veste orange chante au micro, une main levée, devant des choristes", en: "A worship leader in an orange jacket sings into a microphone, one hand raised, in front of choir members" } },

  { key: "nuru-01", from: "img/nuru-01.jpg", kind: "cover",
    alt: { fr: "Couverture du magazine NURU n° 01, « Servir dans la vision du Père »", en: "Cover of NURU magazine No. 01, “Servir dans la vision du Père”" } },
  { key: "nuru-02", from: "img/nuru-02.jpg", kind: "cover",
    alt: { fr: "Couverture du magazine NURU n° 02, « Les batailles spirituelles »", en: "Cover of NURU magazine No. 02, “Les batailles spirituelles”" } },

  { key: "gallery-preach", from: "img/preach.jpg", kind: "gallery",
    alt: { fr: "Le pasteur Jacques Cremer enseigne derrière un pupitre transparent, la main sur la poitrine", en: "Pastor Jacques Cremer teaching behind a clear pulpit, a hand on his chest" } },
  { key: "gallery-hands", from: "img/hands.jpg", kind: "gallery",
    alt: { fr: "Un homme lève les deux mains pendant la prière (photo en noir et blanc)", en: "A man lifts both hands during prayer (black-and-white photo)" } },
  { key: "gallery-worship", from: "img/worship.jpg", kind: "gallery",
    alt: { fr: "Vue de dos, une personne lève la main pendant la louange (photo en noir et blanc)", en: "Seen from behind, a person raises a hand during praise (black-and-white photo)" } },
  { key: "gallery-raised-hand", from: "img/raised-hand.jpg", kind: "gallery",
    alt: { fr: "Une main levée au-dessus de l’assemblée (photo en noir et blanc)", en: "A hand raised above the congregation (black-and-white photo)" } },
  { key: "gallery-open-hands", from: "img/open-hands.jpg", kind: "gallery",
    alt: { fr: "Gros plan sur des mains ouvertes dans la prière (photo en noir et blanc)", en: "Close-up of hands open in prayer (black-and-white photo)" } },
  { key: "gallery-praying", from: "img/praying.jpg", kind: "gallery",
    alt: { fr: "L’assemblée debout en prière, un homme le poing levé (photo en noir et blanc)", en: "The congregation standing in prayer, one man with a raised fist (black-and-white photo)" } },
  { key: "gallery-gathered", from: "img/gathered.jpg", kind: "gallery",
    alt: { fr: "Vue large de l’assemblée debout en prière (photo en noir et blanc)", en: "Wide view of the congregation standing in prayer (black-and-white photo)" } },

  { key: "event-seminaire", from: "img/seminaire.jpg", kind: "poster",
    alt: { fr: "Affiche du séminaire eschatologique, du 10 au 15 novembre 2026, avec le pasteur Jacques Cremer", en: "Poster of the eschatology seminar, 10 to 15 November 2026, with Pastor Jacques Cremer" } },
  { key: "event-culte-des-familles", from: "img/culte-familles.jpg", kind: "poster",
    alt: { fr: "Affiche du culte des familles, vendredi 20 novembre 2026, de 12h à 19h", en: "Poster of the family service, Friday 20 November 2026, 12:00 to 19:00" } },
  { key: "event-men-of-impact", from: "img/men-of-impact.jpg", kind: "poster",
    alt: { fr: "Affiche « Men of Impact · sans tabou », mardi 17 novembre 2026", en: "Poster “Men of Impact · sans tabou”, Tuesday 17 November 2026" } },
  { key: "event-semaine-de-priere", from: "img/prayer-week.jpg", kind: "poster",
    alt: { fr: "Affiche de la semaine spéciale de prière, du 28 au 30 octobre 2026", en: "Poster of the special week of prayer, 28 to 30 October 2026" } },
];

async function encode(source, width, height, budget) {
  let best = null;
  for (const quality of [78, 72, 66, 60, 54, 48, 42, 36]) {
    const { data, info } = await sharp(source).rotate().resize({ width, height, fit: "inside", withoutEnlargement: true })
      .webp({ quality, effort: 6, smartSubsample: true }).toBuffer({ resolveWithObject: true });
    best = { data, info, quality };
    if (data.length <= budget) break;
  }
  return best;
}

async function main() {
  const sourceDir = process.argv[2];
  if (!sourceDir) throw new Error("usage: node scripts/optimize-slm-images.mjs /path/to/unpacked/old-site");
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  let total = 0;
  for (const image of IMAGES) {
    const [width, height, budget] = KINDS[image.kind];
    const { data, info, quality } = await encode(resolve(sourceDir, image.from), width, height, budget);
    const file = `${image.key}.webp`;
    writeFileSync(resolve(OUT_DIR, file), data);
    total += data.length;
    manifest.push({
      id: mediaId(image.key), key: image.key, kind: image.kind, source: image.from,
      static_path: `${PUBLIC_BASE}/${file}`, file, mime_type: "image/webp",
      width: info.width, height: info.height, bytes: data.length, alt: image.alt,
    });
    console.log(`${file.padEnd(34)} ${String(info.width).padStart(4)}x${String(info.height).padEnd(4)} q${quality} ${(data.length / 1000).toFixed(1)} kB${data.length > budget ? "  OVER BUDGET" : ""}`);
  }
  writeFileSync(MANIFEST, `${JSON.stringify({ _note: "GENERATED by scripts/optimize-slm-images.mjs. INTERIM: files are static assets under public/churches/slm until Supabase Storage is live.", images: manifest }, null, 2)}\n`);
  console.log(`${manifest.length} images, ${(total / 1000).toFixed(1)} kB in total → ${OUT_DIR}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
