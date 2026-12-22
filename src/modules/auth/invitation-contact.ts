import { isPhoneEntry, loginPhone } from "./phone";

/** The number of an invitation addressed to a telephone; null for an e-mail address. */
export const invitedPhone = (contact: string): string | null => (isPhoneEntry(contact) ? loginPhone(contact) : null);

/** Columns of `invitations` for the contact typed. The database replaces the address of a telephone invitation. */
export function invitationContact(contact: string): { email: string; phone?: string } {
  const phone = invitedPhone(contact);
  return phone ? { email: "phone@pending", phone } : { email: contact };
}
