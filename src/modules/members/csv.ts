/** Reading a member list saved from a spreadsheet as CSV. No I/O here. */

export const IMPORT_MAX_ROWS = 500;

/** Splits CSV text into rows of cells. The separator (; , or tab) is read from the first line; quotes may wrap cells. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = text.split("\n", 1)[0] ?? "";
  const count = (separator: string) => firstLine.split(separator).length;
  const separator = count(";") >= count(",") && count(";") >= count("\t") ? ";" : count("\t") > count(",") ? "\t" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === separator) {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((cells) => cells.some((value) => value !== ""));
}

const ALIASES: Record<string, readonly string[]> = {
  last_name: ["nom", "lastname", "nomdefamille", "surname"],
  first_name: ["prenom", "firstname"],
  other_names: ["postnom", "othernames", "autresnoms"],
  gender: ["sexe", "gender", "genre"],
  date_of_birth: ["datedenaissance", "naissance", "dateofbirth", "birthdate"],
  phone: ["telephone", "tel", "phone", "mobile"],
  email: ["email", "courriel", "mail"],
  address: ["adresse", "address"],
  joined_on: ["datedadhesion", "adhesion", "joinedon", "datejoined"],
  status: ["statut", "status"],
};
const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const columnOf = (header: string) => {
  const key = plain(header);
  return Object.keys(ALIASES).find((column) => plain(column) === key || ALIASES[column].includes(key)) ?? null;
};

const GENDERS: Record<string, string> = { f: "female", femme: "female", female: "female", feminin: "female", m: "male", h: "male", homme: "male", male: "male", masculin: "male" };
const STATUSES: Record<string, string> = { actif: "active", active: "active", candidat: "candidate", candidate: "candidate", inactif: "inactive", inactive: "inactive" };

/** DD/MM/YYYY (day first, as written in the DRC) or YYYY-MM-DD → YYYY-MM-DD. Anything else is left for the database to refuse. */
export function importDate(value: string): string {
  const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  return dayFirst ? `${dayFirst[3]}-${dayFirst[2].padStart(2, "0")}-${dayFirst[1].padStart(2, "0")}` : value;
}

export interface ImportSheet {
  rows: Record<string, string>[];
  /** Column titles of the file that were not recognised (their content is ignored). */
  unknown: string[];
  /** True when the first line has no "last name" or no "first name" column. */
  missingNames: boolean;
}

/** First line = column titles (French or English); the other lines = one person each. */
export function readImportSheet(text: string): ImportSheet {
  const [header = [], ...lines] = parseCsv(text);
  const columns = header.map(columnOf);
  const rows = lines.map((cells) => {
    const row: Record<string, string> = {};
    columns.forEach((column, index) => {
      const value = cells[index] ?? "";
      if (!column || value === "") return;
      if (column === "gender") row[column] = GENDERS[plain(value)] ?? value;
      else if (column === "status") row[column] = STATUSES[plain(value)] ?? value;
      else if (column === "date_of_birth" || column === "joined_on") row[column] = importDate(value);
      else row[column] = value.slice(0, 300);
    });
    return row;
  });
  return {
    rows,
    unknown: header.filter((title, index) => title !== "" && columns[index] === null),
    missingNames: !columns.includes("last_name") || !columns.includes("first_name"),
  };
}

/** One CSV cell. Text a spreadsheet would run as a formula is neutralised; phone numbers such as +243… are left alone. */
export function csvCell(value: string | null, separator: string): string {
  let text = value ?? "";
  if (/^[=@]/.test(text) || /^[+-](?![\d\s().-]*$)/.test(text)) text = `'${text}`;
  return text.includes('"') || text.includes(separator) || /[\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Key of an extra field, made from its French label: "Lieu de naissance" → "lieu_de_naissance". */
export function fieldKey(label: string): string {
  const base = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const key = /^[a-z]/.test(base) ? base : `f_${base}`;
  return key.slice(0, 40).replace(/_+$/, "").padEnd(2, "x");
}
