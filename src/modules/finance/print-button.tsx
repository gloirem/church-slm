"use client";

import { buttonClasses } from "@/components/ui/button";

/** Opens the browser's print dialog, from which the report is printed or saved as a PDF. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClasses("secondary", "print:hidden")}>
      {label}
    </button>
  );
}
