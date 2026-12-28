const COUNTRY = new Intl.DisplayNames(["fr"], { type: "region" });

interface AddressParts {
  addr_number: string | null;
  addr_avenue: string | null;
  addr_quarter: string | null;
  addr_commune: string | null;
  addr_city: string | null;
  addr_country: string | null;
}

/** "N° 904, av. Kabinda, Q/ Joli Site, Kolwezi, Congo-Kinshasa"; null when no street, quarter, commune or city is given. */
export function fullAddress(parts: AddressParts): string | null {
  if (!parts.addr_avenue && !parts.addr_quarter && !parts.addr_commune && !parts.addr_city) return null;
  const without = (value: string | null, start: RegExp) => value?.replace(start, "") || null;
  const avenue = without(parts.addr_avenue, /^av(enue|\.)?\s+/i);
  const quarter = without(parts.addr_quarter, /^q(uartier)?\s*[/.:]?\s+|^q\s*\//i);
  return [
    parts.addr_number && `N° ${parts.addr_number}`,
    avenue && `av. ${avenue}`,
    quarter && `Q/ ${quarter.trim()}`,
    parts.addr_commune && `C/ ${parts.addr_commune}`,
    parts.addr_city,
    parts.addr_country && COUNTRY.of(parts.addr_country),
  ]
    .filter(Boolean)
    .join(", ");
}
