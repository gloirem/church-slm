import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_KEYS, helpKeyFor } from "./routes";

const messages = (locale: string) => JSON.parse(readFileSync(join(process.cwd(), "src/i18n/messages", `${locale}.json`), "utf8"));

describe("help for each page", () => {
  it("finds the right help, fixed words before ids", () => {
    expect(helpKeyFor("/app")).toBe("home");
    expect(helpKeyFor("/app/members/new")).toBe("membersNew");
    expect(helpKeyFor("/app/members/3f2c/edit")).toBe("memberEdit");
    expect(helpKeyFor("/app/members/3f2c")).toBe("memberRecord");
    expect(helpKeyFor("/app/members/celebrations")).toBe("celebrations");
    expect(helpKeyFor("/app/care/appointments/person")).toBe("interviewPerson");
    expect(helpKeyFor("/app/care/appointments/9a1b")).toBe("interviewSheet");
    expect(helpKeyFor("/app/finance/requests")).toBe("financeRequests");
    expect(helpKeyFor("/app/admin/roles")).toBe("adminRoles");
    expect(helpKeyFor("/app/website/sermons/12")).toBe("websiteItem");
    expect(helpKeyFor("/app/nowhere/at/all")).toBe("general");
  });
  it("has plain help in French and English for every page", () => {
    for (const locale of ["fr", "en"]) {
      const pages = messages(locale).help.pages;
      for (const key of HELP_KEYS) {
        expect(pages[key], `${locale}.${key}`).toBeDefined();
        expect(pages[key].steps.length).toBeGreaterThan(0);
        expect(pages[key].purpose.length).toBeLessThan(140);
      }
    }
  });
});
