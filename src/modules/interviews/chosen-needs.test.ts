import { expect, test } from "vitest";
import { chosenNeeds } from "./people";

test("the groups chosen in a form: no blanks, no repeats", () => {
  expect(chosenNeeds(["Santé", "", " sante ", "Mariage", "MARIAGE"])).toEqual(["Santé", "Mariage"]);
  expect(chosenNeeds([""])).toEqual([]);
});
