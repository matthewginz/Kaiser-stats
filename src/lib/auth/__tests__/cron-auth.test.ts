import { describe, expect, it } from "vitest";
import { isAuthorizedCron } from "../cron-auth";

describe("isAuthorizedCron", () => {
  it("accepts only the exact secret", () => {
    expect(isAuthorizedCron("Bearer s3cret", "s3cret")).toBe(true);
    expect(isAuthorizedCron("Bearer wrong", "s3cret")).toBe(false);
    expect(isAuthorizedCron(null, "s3cret")).toBe(false);
  });

  it("fails closed when the secret is not configured", () => {
    expect(isAuthorizedCron("Bearer undefined", "")).toBe(false);
    expect(isAuthorizedCron("Bearer ", "")).toBe(false);
  });
});
