import { expect, it } from "vitest";
import { fullAddress } from "./address";

const none = { addr_number: null, addr_avenue: null, addr_quarter: null, addr_commune: null, addr_city: null, addr_country: "CD" };
it("writes the address from its parts, and leaves it alone without them", () => {
  expect(fullAddress(none)).toBeNull();
  expect(fullAddress({ ...none, addr_number: "904", addr_avenue: "avenue Kabinda", addr_quarter: "Q/Joli Site", addr_commune: "Dilala", addr_city: "Kolwezi" })).toBe("N° 904, av. Kabinda, Q/ Joli Site, C/ Dilala, Kolwezi, Congo-Kinshasa");
});
