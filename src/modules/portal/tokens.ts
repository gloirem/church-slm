import { createHash, randomBytes } from "node:crypto";

/** Server side only (Node crypto). The token is shown once to the person who invites; only its hash is stored. */
export const newInvitationToken = (): string => randomBytes(32).toString("base64url");

/** Same value as the database computes in `accept_invitation`: hex SHA-256 of the UTF-8 token. */
export const hashInvitationToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");
