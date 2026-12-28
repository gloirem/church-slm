/** The membership card of the church's file, front and back, drawn on a canvas (85.6 × 54 mm, 1012 × 638 px). Browser only. */
import QRCode from "qrcode";

export interface CardDesign {
  /** The two lines beside the logo. */
  title: string;
  subtitle: string;
  logo: string | null;
  dark: string;
  gold: string;
  verse: string;
  verseReference: string;
  contact: string[];
  signatory: string;
}
export interface CardWords {
  card: string;
  member: string;
  number: string;
  since: string;
  department: string;
  valid: string;
  check: string;
  checkLines: string[];
}
export interface CardData {
  id: string;
  name: string;
  last: string;
  names: string;
  number: string;
  since: string;
  department: string;
  valid: string;
  photo: string | null;
  /** What the QR code says. */
  code: string;
}

export const CARD_WIDTH = 1012;
export const CARD_HEIGHT = 638;
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = "Arial, Helvetica, sans-serif";
const HEAVY = '"Arial Black", Arial, Helvetica, sans-serif';

const picture = (src: string | null) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    if (!src) return resolve(null);
    const image = new Image();
    if (!src.startsWith("/") && !src.startsWith("data:")) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });

function blank(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const g = canvas.getContext("2d")!;
  rounded(g, 0, 0, CARD_WIDTH, CARD_HEIGHT, 40);
  g.clip();
  return [canvas, g];
}
function rounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
const spacing = (g: CanvasRenderingContext2D, value: number) => {
  if ("letterSpacing" in g) g.letterSpacing = `${value}px`;
};
/** Writes a line, smaller if it does not fit. */
function fitted(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, size: number, style: string, family: string, least = 14) {
  let at = size;
  do {
    g.font = `${style} ${at}px ${family}`;
    at -= 2;
  } while (g.measureText(text).width > max && at > least);
  g.fillText(text, x, y);
}

export async function drawFront(card: CardData, design: CardDesign, words: CardWords): Promise<HTMLCanvasElement> {
  const [logo, photo] = await Promise.all([picture(design.logo), picture(card.photo)]);
  const [canvas, g] = blank();
  g.fillStyle = "#fff";
  g.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  g.fillStyle = design.dark;
  g.fillRect(0, 0, CARD_WIDTH, 160);
  g.fillStyle = design.gold;
  g.fillRect(0, 160, CARD_WIDTH, 6);
  let left = 44;
  if (logo) {
    g.save();
    g.beginPath();
    g.arc(92, 82, 60, 0, 7);
    g.fillStyle = "#fff";
    g.fill();
    g.clip();
    g.drawImage(logo, 32, 22, 120, 120);
    g.restore();
    left = 176;
  }
  g.fillStyle = "#fff";
  fitted(g, design.title, left, 84, CARD_WIDTH - left - 220, 50, "400", SERIF, 22);
  g.fillStyle = design.gold;
  g.font = `700 17px ${SANS}`;
  spacing(g, 7);
  g.fillText(design.subtitle.toUpperCase(), left + 2, 120);
  g.textAlign = "right";
  g.fillStyle = "#fff";
  g.font = `700 18px ${SANS}`;
  spacing(g, 4);
  g.fillText(words.card.toUpperCase(), CARD_WIDTH - 34, 70);
  g.fillStyle = design.gold;
  g.fillText(words.member.toUpperCase(), CARD_WIDTH - 34, 98);
  g.textAlign = "left";
  spacing(g, 0);

  const [px, py, pw, ph] = [44, 196, 212, 278];
  g.save();
  rounded(g, px, py, pw, ph, 16);
  g.fillStyle = "#eef1f6";
  g.fill();
  g.clip();
  if (photo) {
    const scale = Math.max(pw / photo.width, ph / photo.height);
    const [w, h] = [photo.width * scale, photo.height * scale];
    g.drawImage(photo, px + (pw - w) / 2, py + (ph - h) / 2, w, h);
  } else {
    g.fillStyle = "#c9d1df";
    g.beginPath();
    g.arc(px + pw / 2, py + 108, 58, 0, 7);
    g.fill();
    g.beginPath();
    g.ellipse(px + pw / 2, py + ph + 20, 112, 124, 0, Math.PI, 0);
    g.fill();
  }
  g.restore();
  g.strokeStyle = design.gold;
  g.lineWidth = 5;
  rounded(g, px, py, pw, ph, 16);
  g.stroke();

  const x = 294;
  const room = CARD_WIDTH - x - 44;
  g.fillStyle = design.dark;
  fitted(g, card.last.toLocaleUpperCase("fr"), x, 262, room, 50, "900", HEAVY, 24);
  g.fillStyle = "#4a5568";
  fitted(g, card.names, x, 302, room, 28, "400", SANS, 16);
  g.fillStyle = design.gold;
  g.fillRect(x, 330, room, 2);
  const cell = (label: string, value: string, at: number, y: number) => {
    g.fillStyle = "#6b7280";
    g.font = `700 13px ${SANS}`;
    spacing(g, 2.5);
    g.fillText(label.toUpperCase(), at, y);
    spacing(g, 0);
    g.fillStyle = design.dark;
    fitted(g, value, at, y + 32, room / 2 - 14, 25, "700", SANS);
  };
  cell(words.number, card.number, x, 378);
  cell(words.since, card.since, x + room / 2 + 6, 378);
  cell(words.department, card.department, x, 456);
  cell(words.valid, card.valid, x + room / 2 + 6, 456);
  g.fillStyle = design.dark;
  g.fillRect(0, CARD_HEIGHT - 84, CARD_WIDTH, 8);
  g.fillStyle = design.gold;
  g.fillRect(0, CARD_HEIGHT - 76, CARD_WIDTH, 76);
  return canvas;
}

export async function drawBack(card: CardData, design: CardDesign, words: CardWords): Promise<HTMLCanvasElement> {
  const [canvas, g] = blank();
  g.fillStyle = design.dark;
  g.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  g.fillStyle = design.gold;
  g.fillRect(0, CARD_HEIGHT - 10, CARD_WIDTH, 10);
  const [qx, qy, side, margin] = [56, 52, 292, 24];
  g.fillStyle = "#fff";
  rounded(g, qx, qy, side, side, 22);
  g.fill();
  const { modules } = QRCode.create(card.code, { errorCorrectionLevel: "M" });
  const cell = (side - 2 * margin) / modules.size;
  g.fillStyle = design.dark;
  for (let row = 0; row < modules.size; row += 1)
    for (let column = 0; column < modules.size; column += 1)
      if (modules.get(row, column)) g.fillRect(Math.floor(qx + margin + column * cell), Math.floor(qy + margin + row * cell), Math.ceil(cell), Math.ceil(cell));

  const x = 400;
  g.fillStyle = design.gold;
  g.font = `700 22px ${SANS}`;
  spacing(g, 5);
  g.fillText(words.check.toUpperCase(), x, 112);
  spacing(g, 0);
  g.fillStyle = "#fff";
  words.checkLines.forEach((line, index) => fitted(g, line, x, 156 + index * 32, CARD_WIDTH - x - 56, 22, "400", SANS));
  g.fillStyle = "#9fb0c8";
  g.font = `400 17px ${SANS}`;
  g.fillText(card.number, x, 284);
  if (design.verse) {
    g.textAlign = "center";
    g.fillStyle = "#fff";
    fitted(g, design.verse, CARD_WIDTH / 2, 424, CARD_WIDTH - 100, 27, "italic 700", SERIF, 18);
    g.fillStyle = design.gold;
    g.font = `700 16px ${SANS}`;
    spacing(g, 2);
    g.fillText(design.verseReference.toUpperCase(), CARD_WIDTH / 2, 460);
    spacing(g, 0);
    g.textAlign = "left";
  }
  g.fillStyle = "rgba(255,255,255,.28)";
  g.fillRect(56, 496, CARD_WIDTH - 112, 2);
  g.fillStyle = "#fff";
  design.contact.forEach((line, index) => fitted(g, line, 56, 540 + index * 32, 560, 17, "400", SANS, 12));
  g.fillStyle = "rgba(255,255,255,.75)";
  g.fillRect(CARD_WIDTH - 300, 556, 244, 2);
  g.textAlign = "center";
  g.fillStyle = design.gold;
  g.font = `700 15px ${SANS}`;
  spacing(g, 2);
  g.fillText(design.signatory.toUpperCase(), CARD_WIDTH - 178, 590);
  return canvas;
}

/** Front and back side by side in one picture. */
export function sideBySide(front: HTMLCanvasElement, back: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH * 2 + 40;
  canvas.height = CARD_HEIGHT;
  const g = canvas.getContext("2d")!;
  g.drawImage(front, 0, 0);
  g.drawImage(back, CARD_WIDTH + 40, 0);
  return canvas;
}
