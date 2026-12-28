import { describe, expect, it } from "vitest";
import { chosenColumns, databaseColumns, EXPORT_PRESETS, exportColumns, streetOf } from "./export-columns";

const FIELDS = ["quartier", "ville", "commune", "qualification", "cellule"];

describe("columns of the Excel export", () => {
  it("offers the church's own fields, each once, in its group", () => {
    const columns = exportColumns(FIELDS);
    expect(new Set(columns.map((column) => column.key)).size).toBe(columns.length);
    expect(columns.find((column) => column.key === "f_cellule")?.group).toBe("other");
    expect(columns.filter((column) => column.group === "address").map((column) => column.key)).toEqual(["street", "address", "f_quartier", "f_commune", "f_ville"]);
  });

  it("keeps the asked columns that exist, in the order of the file", () => {
    expect(chosenColumns({ col: ["phone", "last_name", "f_secret", "photo_path"] }, exportColumns(FIELDS))).toEqual(["last_name", "phone"]);
  });

  it("has every column Pastor Jacques asked for in « Visites »", () => {
    expect(chosenColumns({ col: [...EXPORT_PRESETS.visits] }, exportColumns(FIELDS))).toHaveLength(EXPORT_PRESETS.visits.length);
  });

  it("asks the database for what the worked-out columns need", () => {
    expect(databaseColumns(["street", "age"], ["quartier"]).sort()).toEqual(["address", "date_of_birth", "f_quartier"]);
  });

  it("finds the avenue in the full address", () => {
    expect(streetOf("Nkisu 12, Latin, Kolwezi", ["Latin", null, "Kolwezi"])).toBe("Nkisu 12");
    expect(streetOf("Exemple 9, JOLI SITE, Kolwezi, Derrière le marché", ["Joli Site", undefined, "kolwezi"])).toBe("Exemple 9, Derrière le marché");
    expect(streetOf("Joli Site, Kolwezi", ["Joli Site", null, "Kolwezi"])).toBe("");
    expect(streetOf(null, [])).toBe("");
  });
});
