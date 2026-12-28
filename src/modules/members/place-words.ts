import "server-only";
import { getTranslations } from "next-intl/server";
import type { PlaceWords } from "./place-fields";
import { DIAL } from "./places";

/** Names of the countries and the wording of the country, city and telephone fields. */
export async function getPlaceWords(locale: string): Promise<{ names: Record<string, string>; words: PlaceWords }> {
  const t = await getTranslations("members");
  const countries = new Intl.DisplayNames([locale], { type: "region" });
  const raw = (key: string) => t.raw(`form.places.${key}` as "form.places.usual") as string;
  return {
    names: Object.fromEntries(Object.keys(DIAL).map((code) => [code, countries.of(code) ?? code])),
    words: {
      optional: t("fields.optional"),
      choose: raw("choose"),
      usual: raw("usual"),
      every: raw("every"),
      other: raw("other"),
      typeIt: raw("typeIt"),
      provinceFirst: raw("provinceFirst"),
      countryCode: raw("countryCode"),
      phoneHelp: raw("phoneHelp"),
      phoneAny: raw("phoneAny"),
      phoneWrong: raw("phoneWrong"),
    },
  };
}
