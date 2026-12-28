import { expect, it } from "vitest";
import { checkPhone, splitPhone } from "./phone";
import { DIAL, PHONE_RULES } from "./places";

it("writes a Congolese number the same way however it is typed", () => {
  for (const typed of ["0974280960", "974 280 960", "+243 974280960", "00243974280960", "243974280960"]) expect(checkPhone("CD", typed)).toEqual({ ok: true, value: "+243 97 428 09 60" });
});
it("refuses a number that does not fit the country, accepts none", () => {
  expect(checkPhone("CD", "12345").ok).toBe(false);
  expect(checkPhone("CD", "574280960").ok).toBe(false);
  expect(checkPhone("CD", "abc").ok).toBe(false);
  expect(checkPhone("CD", " ")).toEqual({ ok: true, value: "" });
});
it("finds the country of a number on file", () => {
  expect(splitPhone("+243 97 428 09 60")).toEqual({ country: "CD", national: "974280960" });
  expect(splitPhone("+260971234567")).toEqual({ country: "ZM", national: "971234567" });
  expect(splitPhone("0974280960")).toEqual({ country: "CD", national: "0974280960" });
});
it("every example is a good number", () => {
  for (const [country, rule] of Object.entries(PHONE_RULES)) {
    expect(DIAL[country], country).toBeTruthy();
    expect(checkPhone(country, rule.example).ok, country).toBe(true);
  }
});
