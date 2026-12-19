/** Types of scripts/build-slm-import.mjs, for the unit test that keeps the import and the app in step. */
import type { SlmImportData } from "./slm-rows.mjs";

export const CONTENT_FILE: string;
export const ARCHIVE_FILE: string;
export const MEDIA_FILE: string;
export const OUTPUT_FILE: string;
export const ORG_SLUG: string;
/** The three content files, read from disk. */
export function readSources(): { content: unknown; archive: unknown; media: unknown };
export function buildImportSql(data: SlmImportData): string;
