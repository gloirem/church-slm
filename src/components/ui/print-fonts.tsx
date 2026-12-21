import type { Church } from "@/lib/tenant/types";

/** Fonts of the church's printed sheets: "ChurchTitle" and "ChurchSignature", with plain fallbacks. */
export function PrintFonts({ church }: { church: Pick<Church, "printFonts"> }) {
  const fonts = church.printFonts;
  const face = (family: string, url?: string) => (url ? `@font-face{font-family:"${family}";src:url("${url}") format("opentype");font-display:swap}` : "");
  return <style>{`${face("ChurchTitle", fonts?.title)}${face("ChurchSignature", fonts?.signature)}`}</style>;
}

export const TITLE_FONT = '"ChurchTitle", Georgia, "Times New Roman", serif';
export const SIGNATURE_FONT = '"ChurchSignature", "Brush Script MT", cursive';
