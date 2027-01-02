import { describe, expect, it } from "vitest";
import { isApprovedAccount, parseEmails } from "../membership";

describe("isApprovedAccount", () => {
  it("holds an unmatched new signup, and lets in everyone else", () => {
    expect(isApprovedAccount("provisional", null)).toBe(false);
    expect(isApprovedAccount("regular", null)).toBe(true);
  });

  it("keeps members who onboarded before approval existed", () => {
    expect(isApprovedAccount("provisional", "2026-08-01T00:00:00Z")).toBe(true);
  });
});

describe("parseEmails", () => {
  it("reads a pasted To: line, lowercased and deduped", () => {
    expect(parseEmails('Ari Fox <Ari.Fox@Example.com>, "Bex" <bex@mail.example.org>; ari.fox@example.com\nnot-an-email')).toEqual([
      "ari.fox@example.com",
      "bex@mail.example.org",
    ]);
  });
});
