const names = (locale: string) =>
  Array.from({ length: 12 }, (_, month) => {
    const name = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, month, 1)));
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  });
export const MONTH_NAMES = { fr: names("fr"), en: names("en") };
