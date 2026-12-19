import "server-only";
import { headers } from "next/headers";
import { churchForHost } from "./host";
import type { Church } from "./types";

/**
 * Church of the current request, for server actions and route handlers, where
 * route parameters are not available. The host decides, never the client.
 */
export async function getRequestChurch(): Promise<Church | null> {
  return churchForHost((await headers()).get("host"));
}
