import { describe, expect, it } from "vitest";
import { canSeeNames } from "../privacy";
import type { CurrentUser } from "../session";

const member: CurrentUser = {
  canonicalId: "c001",
  displayName: "Ari",
  isAdmin: false,
  email: "ari@example.com",
  approved: true,
  onboardingCompleted: true,
  positions: [],
};

describe("canSeeNames", () => {
  it("is members-only", () => {
    expect(canSeeNames(member)).toBe(true);
    expect(canSeeNames(null)).toBe(false);
  });

  it("does not count an account that never finished onboarding", () => {
    expect(canSeeNames({ ...member, onboardingCompleted: false })).toBe(false);
  });

  it("does not count an account still waiting for approval", () => {
    expect(canSeeNames({ ...member, approved: false })).toBe(false);
  });
});
