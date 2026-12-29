"use client";

import { buttonClasses } from "@/components/ui/button";

/** Saves a table as a file that Excel opens. */
export function ExportCsv({ label, name, content }: { label: string; name: string; content: string }) {
  function save() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }));
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return <button type="button" onClick={save} className={buttonClasses("secondary", "print:hidden")}>{label}</button>;
}
