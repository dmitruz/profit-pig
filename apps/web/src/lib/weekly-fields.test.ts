import { describe, expect, it } from "vitest";
import { toFormValues, toWeekBody } from "./weekly-fields";

describe("toWeekBody", () => {
  it("turns empty flow counts into 0 and empty stock counts into null", () => {
    const values = toFormValues(null);
    values.farrowings = "5";
    values.pigletsBorn = " 70 ";
    const result = toWeekBody(values);
    expect("body" in result && result.body).toMatchObject({
      farrowings: 5,
      pigletsBorn: 70,
      deadSows: 0,
      sowInventory: null,
      closingWeanerInventory: null,
    });
  });

  it("rejects anything that is not a whole number", () => {
    const values = toFormValues(null);
    values.pigletsSold = "12.5";
    expect(toWeekBody(values)).toEqual({ error: '"Piglets sold" must be a whole number (0 or more).' });
    values.pigletsSold = "-1";
    expect("error" in toWeekBody(values)).toBe(true);
  });

  it("round-trips a saved record", () => {
    const values = toFormValues({ farrowings: 4, sowInventory: null, pigletsSold: 0 });
    expect(values.farrowings).toBe("4");
    expect(values.sowInventory).toBe("");
    expect(values.pigletsSold).toBe("0");
  });
});
