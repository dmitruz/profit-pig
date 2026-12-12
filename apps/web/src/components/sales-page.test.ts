import { describe, expect, it } from "vitest";
import { saleTotal } from "./sales-page";

describe("saleTotal", () => {
  it("multiplies head by price and rounds to cents", () => {
    expect(saleTotal("230", "345")).toBe("79350.00");
    expect(saleTotal("3", "10,335")).toBe("31.01");
  });

  it("is empty until both values are there", () => {
    expect(saleTotal("", "345")).toBe("");
    expect(saleTotal("10", "")).toBe("");
    expect(saleTotal("10", "abc")).toBe("");
  });
});
