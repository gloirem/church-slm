import { PACKAGE_MODULES } from "./packages";
import type { Church, ModuleKey } from "./types";

export function isModuleEnabled(church: Pick<Church, "packageId" | "extraModules">, module: ModuleKey): boolean {
  return PACKAGE_MODULES[church.packageId].includes(module) || (church.extraModules ?? []).includes(module);
}
