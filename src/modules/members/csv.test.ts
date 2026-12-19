import { describe, expect, it } from "vitest";
import { csvCell, fieldKey, importDate, parseCsv, readImportSheet } from "./csv";
import { isMembersRoute, isoDate, parseDirectoryQuery, directoryHref } from "./model";
import { baptismSchema, fieldDefinitionSchema } from "./schemas";

describe("reading a CSV file", () => {
  it("finds the separator, keeps quoted cells whole and skips empty lines", () => {
    expect(parseCsv('\uFEFFNom;Prénom\r\n"KABILA; fils";Jean\r\n\r\n"Dit ""Papa""";Paul\r\n')).toEqual([
      ["Nom", "Prénom"],
      ["KABILA; fils", "Jean"],
      ['Dit "Papa"', "Paul"],
    ]);
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("maps French and English titles, normalises gender, status and dates, and reports unknown columns", () => {
    const sheet = readImportSheet("Nom;Prénom;Sexe;Date de naissance;Téléphone;Statut;Couleur\nKabila;Jean;M;12/04/1990;+243 900;Actif;bleu\nMwamba;Marie;Femme;1988-01-02;;candidat;");
    expect(sheet.missingNames).toBe(false);
    expect(sheet.unknown).toEqual(["Couleur"]);
    expect(sheet.rows).toEqual([
      { last_name: "Kabila", first_name: "Jean", gender: "male", date_of_birth: "1990-04-12", phone: "+243 900", status: "active" },
      { last_name: "Mwamba", first_name: "Marie", gender: "female", date_of_birth: "1988-01-02", status: "candidate" },
    ]);
    expect(readImportSheet("Last name,First name,Date joined\nA,B,2020-05-06").rows).toEqual([{ last_name: "A", first_name: "B", joined_on: "2020-05-06" }]);
  });

  it("says when the name columns are missing", () => {
    expect(readImportSheet("Téléphone;E-mail\n1;a@example.test").missingNames).toBe(true);
  });

  it("reads day-first dates and leaves the rest for the database to refuse", () => {
    expect(importDate("5/3/2021")).toBe("2021-03-05");
    expect(importDate("2021-03-05")).toBe("2021-03-05");
    expect(importDate("mars 2021")).toBe("mars 2021");
  });
});

describe("writing a CSV file", () => {
  it("quotes what needs quoting and neutralises formulas, but not phone numbers", () => {
    expect(csvCell("KABILA; Jean", ";")).toBe('"KABILA; Jean"');
    expect(csvCell('Dit "Papa"', ";")).toBe('"Dit ""Papa"""');
    expect(csvCell("=HYPERLINK(1)", ";")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@cmd", ",")).toBe("'@cmd");
    expect(csvCell("+cmd|x", ",")).toBe("'+cmd|x");
    expect(csvCell("+243 900 000 000", ";")).toBe("+243 900 000 000");
    expect(csvCell(null, ";")).toBe("");
  });
});

describe("extra fields", () => {
  it("makes a key from the French label", () => {
    expect(fieldKey("Lieu de naissance")).toBe("lieu_de_naissance");
    expect(fieldKey("Cellule n°2 !")).toBe("cellule_n_2");
    expect(fieldKey("2e prénom")).toBe("f_2e_prenom");
    expect(fieldKey("x".repeat(80))).toHaveLength(40);
    expect(fieldKey("É")).toMatch(/^[a-z][a-z0-9_]{1,39}$/);
  });

  it("needs at least one choice for a list of choices, one per line", () => {
    expect(fieldDefinitionSchema.safeParse({ label_fr: "Cellule", field_type: "choice", options: "" }).success).toBe(false);
    expect(fieldDefinitionSchema.parse({ label_fr: "Cellule", field_type: "choice", options: "Nord\nSud, Nord" }).options).toEqual(["Nord", "Sud"]);
    expect(fieldDefinitionSchema.safeParse({ label_fr: "", field_type: "text" }).success).toBe(false);
    expect(fieldDefinitionSchema.safeParse({ label_fr: "X", field_type: "photo" }).success).toBe(false);
  });
});

describe("register tools", () => {
  it("accepts the tool addresses and nothing deeper", () => {
    for (const tool of ["applications", "dashboard", "import", "fields", "export"]) expect(isMembersRoute([tool])).toBe(true);
    expect(isMembersRoute(["dashboard", "x"])).toBe(false);
    expect(isMembersRoute(["settings"])).toBe(false);
  });

  it("reads and writes the adhesion-date filters", () => {
    expect(isoDate("2026-02-30")).toBeNull();
    expect(isoDate("2026-02-28")).toBe("2026-02-28");
    const query = parseDirectoryQuery({ from: "2026-01-01", to: "nope" });
    expect([query.joinedFrom, query.joinedTo]).toEqual(["2026-01-01", null]);
    expect(directoryHref(query, 1, "/app/members/export")).toBe("/app/members/export?from=2026-01-01");
  });

  it("requires a date for a baptism", () => {
    expect(baptismSchema.safeParse({ baptized_on: "" }).success).toBe(false);
    expect(baptismSchema.parse({ baptized_on: "2020-03-01", place: " Test " })).toMatchObject({ baptized_on: "2020-03-01", place: "Test", officiant: null });
  });
});
