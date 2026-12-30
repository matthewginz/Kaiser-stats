import { afterEach, describe, expect, it, vi } from "vitest";
import { callGemini } from "../gemini-client";
import { parseConsistentReport, resolveExtractionToGameRecord, separateGluedTallyNames } from "../parse-report";
import type { RawExtraction } from "../types";

const ok = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }), { status: 200 });
const status = (code: number) => new Response("busy", { status: code });

afterEach(() => vi.unstubAllGlobals());

describe("callGemini", () => {
  it("retries while overloaded, then succeeds", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(status(503)).mockResolvedValueOnce(status(503)).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(callGemini("k", "p", [0, 0])).resolves.toBe("{}");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("tries the fallback model once the retries run out", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(status(503)).mockResolvedValueOnce(status(503)).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(callGemini("k", "p", [0])).resolves.toBe("{}");
    expect(fetchMock.mock.calls[2]?.[0]).toContain("gemini-flash-latest");
  });

  it("never retries a used-up quota", async () => {
    const fetchMock = vi.fn().mockResolvedValue(status(429));
    vi.stubGlobal("fetch", fetchMock);
    await expect(callGemini("k", "p", [0, 0])).rejects.toThrow("429");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("separateGluedTallyNames", () => {
  it("separates names the email ran together", () => {
    expect(separateGluedTallyNames("Goals:\nAmy-2, Max-2Jake-2, Kim, Bo L")).toBe("Goals:\nAmy-2, Max-2\nJake-2, Kim, Bo L");
    expect(separateGluedTallyNames("Goals:\nLeo-2, Kim, YanaAlan")).toBe("Goals:\nLeo-2, Kim, Yana\nAlan");
    expect(separateGluedTallyNames("Goals: Gary-2 (nice one)Jake - 2")).toBe("Goals: Gary-2 (nice one)\nJake - 2");
  });

  it("leaves everything outside the tally alone", () => {
    const text = "We won 4:2.Good game by McAdam\n\nGoals:\nBo SI-2\n\nReply: nice.Yes";
    expect(separateGluedTallyNames(text)).toBe(text);
  });
});

const extraction = (homeScore: number | null, awayScore: number | null, scorers: [string, "home" | "away"][]): RawExtraction =>
  ({
    date: "2026-11-28",
    league: "saturday",
    homeRosterRaw: [],
    awayRosterRaw: [],
    homeTeamLabelRaw: null,
    awayTeamLabelRaw: null,
    homeScore,
    awayScore,
    goals: scorers.map(([scorerRaw, team]) => ({ scorerRaw, assistRaw: null, team })),
    mvpRaw: null,
    notableMentions: [],
    pickOrderRaw: null,
    preDraftBalanceRaw: null,
  }) as RawExtraction;

describe("parseConsistentReport", () => {
  const short = extraction(1, 1, [["Amy", "home"]]);
  const good = extraction(1, 1, [["Amy", "home"], ["Bo", "away"]]);

  it("reads again when the goals don't add up, and keeps the reading that does", async () => {
    const parse = vi.fn().mockResolvedValueOnce(short).mockResolvedValueOnce(good);
    await expect(parseConsistentReport(parse)).resolves.toBe(good);
  });

  it("rejects a rereading that only adds up because it changed the score", async () => {
    const parse = vi.fn().mockResolvedValueOnce(short).mockResolvedValue(extraction(1, 0, [["Amy", "home"]]));
    await expect(parseConsistentReport(parse)).resolves.toBe(short);
    expect(parse).toHaveBeenCalledTimes(3);
  });

  it("reads once when it already adds up or no score was stated", async () => {
    for (const first of [good, extraction(null, null, [["Amy", "home"]])]) {
      const parse = vi.fn().mockResolvedValue(first);
      await expect(parseConsistentReport(parse)).resolves.toBe(first);
      expect(parse).toHaveBeenCalledTimes(1);
    }
  });
});

it("names the scorer whose goal was left out", () => {
  const known = [{ canonicalId: "034", displayName: "Eri", aliases: [], knownEmails: [], leagues: [], status: "regular" as const }];
  const { gameRecord } = resolveExtractionToGameRecord(extraction(0, 1, [["Eli", "away"]]), known, {
    gameId: "g",
    source: "s",
    fallbackDate: "2026-11-28",
    fallbackLeague: "saturday",
  });
  expect(gameRecord.status).toBe("pending_review");
  expect(gameRecord.reviewReason).toContain("wasn't recognized: Eli");
});
