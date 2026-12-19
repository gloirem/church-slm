import { DEMO_CHURCH_SLUG, PILOT_CHURCH_SLUG } from "@/lib/tenant/churches";
import { EMPTY_DATASET } from "./build";
import { DEMO_DATASET } from "./demo";
import { SLM_DATASET } from "./slm";
import type { Dataset } from "./types";

/** Content served while no database is connected. */
export function fileDataset(churchSlug: string): Dataset {
  if (churchSlug === PILOT_CHURCH_SLUG) return SLM_DATASET;
  if (churchSlug === DEMO_CHURCH_SLUG) return DEMO_DATASET;
  return EMPTY_DATASET;
}
