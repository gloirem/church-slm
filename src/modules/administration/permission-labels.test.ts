import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { groupPermissions, permissionLabel, PERMISSION_AREAS, roleCode } from "./permission-labels";

/** Every church permission the migrations create, read from the SQL itself. */
function permissionCodes(): string[] {
  const dir = join(process.cwd(), "supabase");
  const files = [...readdirSync(join(dir, "seed")).map((name) => join(dir, "seed", name)), ...readdirSync(join(dir, "migrations")).map((name) => join(dir, "migrations", name))];
  const codes = new Set<string>();
  for (const file of files) {
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    {
      for (const match of text.matchAll(/\(\s*'([a-z_]+(?:\.[a-z_]+)+)'\s*,\s*'tenant'/g)) codes.add(match[1]);
    }
  }
  return [...codes];
}

describe("permission words", () => {
  it("describes every church permission in French and English", () => {
    const codes = permissionCodes();
    expect(codes.length).toBeGreaterThan(40);
    const missing = codes.filter((code) => permissionLabel(code, "fr") === code);
    expect(missing).toEqual([]);
    for (const area of PERMISSION_AREAS) for (const [fr, en] of Object.values(area.codes)) expect(fr && en).toBeTruthy();
  });
  it("groups by area and puts unknown codes last", () => {
    const groups = groupPermissions(["persons.view", "finance.view", "zzz.new"]);
    expect(groups.map((group) => group.area?.key ?? null)).toEqual(["people", "finance", null]);
  });
  it("makes a valid role code from a French name", () => {
    expect(roleCode("Secrétariat d'accueil")).toBe("c_secretariat_d_accueil");
    expect(roleCode("!!")).toBe("c_role");
    expect(roleCode("Équipe")).toMatch(/^[a-z][a-z0-9_]*$/);
  });
});
