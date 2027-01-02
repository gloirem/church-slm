import { describe, expect, it } from "vitest";
import { departmentHref, departmentTools, whatsappNumber } from "./home";

describe("a department's first page", () => {
  it("offers only the screens the reader may open", () => {
    expect(departmentTools("finances", new Set(["finance"])).map((tool) => tool.key)).toEqual(["finance", "giving"]);
    expect(departmentTools("finances", new Set(["members"]))).toEqual([]);
    expect(departmentTools("evangelisation_yx40", new Set(["evangelism"])).map((tool) => tool.href)).toEqual(["/app/evangelism"]);
  });
  it("opens evangelism on its menu page for those who may see it", () => {
    const row = { id: "x", code: "evangelisation_yx40", name: "Évangélisation" };
    expect(departmentHref(row, true)).toBe("/app/evangelism");
    expect(departmentHref({ id: "x", name: "Évangélisation" }, true)).toBe("/app/evangelism");
    expect(departmentHref({ id: "x", code: "evang_t", name: "Évangélisation" }, true)).toBe("/app/evangelism");
    expect(departmentHref(row, false)).toBe("/app/ministries/x");
    expect(departmentHref({ id: "y", code: "louange", name: "Louange" }, true)).toBe("/app/ministries/y");
  });
  it("turns a Congolese number into a WhatsApp one", () => {
    expect(whatsappNumber("0977 288 703")).toBe("243977288703");
    expect(whatsappNumber("+243 977 288 703 / 081")).toBe("243977288703");
    expect(whatsappNumber("977288703")).toBe("243977288703");
    expect(whatsappNumber("12")).toBeNull();
  });
});
