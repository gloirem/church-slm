import { readMinistryDocument } from "./actions";

/** Saves a department's document on the reader's device. */
export async function downloadDocument(id: string): Promise<boolean> {
  try {
    const file = await readMinistryDocument(id);
    if (!file) return false;
    const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, "")), (char) => char.charCodeAt(0));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
    link.download = file.file_name;
    document.body.append(link);
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
      link.remove();
    }, 2000);
    return true;
  } catch {
    return false;
  }
}
