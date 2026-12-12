import { describe, expect, it } from "vitest";
import { errorMessage } from "./api";

describe("errorMessage", () => {
  it("reads Zod issues from the API", () => {
    expect(errorMessage({ issues: [{ path: ["amount"], message: "Decimal with up to 2 decimals" }] }, 400)).toBe(
      "amount: Decimal with up to 2 decimals",
    );
  });

  it("reads NestJS messages", () => {
    expect(errorMessage({ message: "Invalid email or password" }, 401)).toBe("Invalid email or password");
    expect(errorMessage({ message: ["a", "b"] }, 400)).toBe("a; b");
  });

  it("falls back to a plain sentence", () => {
    expect(errorMessage(null, 503)).toMatch(/server/);
    expect(errorMessage(null, 401)).toMatch(/sign in/);
  });
});
