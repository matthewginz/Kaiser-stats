import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addAllowedEmails, approveMember, completeOnboarding, linkPlayerAfterLogin, removeMember, restoreMember } from "../actions";
import { listAllowedEmails, listMembers } from "../members-data";
import { getCurrentUser } from "../session";
import { postChatMessage } from "@/lib/chat/actions";
import { cancelSelfCheckIn, checkInSelf } from "@/lib/matchday/actions";

/**
 * Runs the real Server Actions and the real supabase-js client against a tiny
 * in-memory PostgREST stand-in, so these cover who actually gets in.
 */
type Row = Record<string, unknown>;
let db: Record<string, Row[]>;
let allowlistMissing = false;
let caller: { id: string; email: string; email_confirmed_at: string | null } | null = null;

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: caller } }), updateUser: async () => ({ error: null }) },
  }),
}));

function matches(row: Row, params: URLSearchParams): boolean {
  return [...params].every(([column, filter]) => {
    if (filter === "is.null") return row[column] == null;
    if (filter === "not.is.null") return row[column] != null;
    if (filter.startsWith("eq.")) return String(row[column]) === filter.slice(3);
    if (filter.startsWith("neq.")) return String(row[column]) !== filter.slice(4);
    return true;
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const table = url.pathname.split("/").pop() ?? "";
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : null;
  const send = (status: number, value: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (table === "allowed_emails" && allowlistMissing) return send(404, { code: "PGRST205", message: "missing" });

  const rows = (db[table] ??= []);
  let result = req.method === "POST" ? [] : rows.filter((row) => matches(row, url.searchParams));
  if (req.method === "PATCH") result.forEach((row) => Object.assign(row, body));
  if (req.method === "DELETE") db[table] = rows.filter((row) => !result.includes(row));
  if (req.method === "POST") {
    result = ([body].flat() as Row[])
      .filter((row) => table !== "allowed_emails" || !rows.some((r) => r.email === row.email))
      .map((row) => (table === "players" ? player(String(row.canonical_id), row) : row));
    rows.push(...result);
  }
  send(200, (req.headers.accept ?? "").includes("pgrst.object") ? (result[0] ?? null) : result);
});

function player(id: string, overrides: Row = {}): Row {
  return {
    canonical_id: id, display_name: id, roster_name: null, aliases: [], known_emails: [], leagues: [], positions: [],
    status: "regular", auth_user_id: null, is_admin: false, onboarding_completed_at: null, ...overrides,
  };
}

function signInAs(email: string, confirmed = true) {
  caller = { id: `auth-${email}`, email, email_confirmed_at: confirmed ? "2027-01-01T00:00:00Z" : null };
}

const ownRow = (email: string) => db.players!.find((p) => p.auth_user_id === `auth-${email}`);

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  allowlistMissing = false;
  db = {
    allowed_emails: [{ email: "listed@example.com" }],
    players: [
      // "provisional" but onboarded: a member from before approval existed.
      player("admin", {
        auth_user_id: "auth-admin@example.com", known_emails: ["admin@example.com"],
        is_admin: true, status: "provisional", onboarding_completed_at: "2026-08-01T00:00:00Z",
      }),
      player("017", { display_name: "Cy Okafor", roster_name: "Cy Okafor" }),
      player("020", { known_emails: ["known@example.com"] }),
    ],
  };
});

describe("who gets in at signup", () => {
  it("keeps members who joined before approval existed", async () => {
    signInAs("admin@example.com");
    expect((await getCurrentUser())?.approved).toBe(true);
  });

  it("lets in a listed email, and merges it into that person's history", async () => {
    signInAs("Listed@Example.com");
    await linkPlayerAfterLogin();
    expect((await getCurrentUser())?.approved).toBe(true);
    expect(await completeOnboarding("Cy", "Cy Okafor", null)).toEqual({ ok: true });
    expect(ownRow("Listed@Example.com")?.canonical_id).toBe("017");
    expect((await completeOnboarding("Cy", "Somebody Else", null)).ok).toBe(false);
  });

  it("lets in a known player's own email", async () => {
    signInAs("known@example.com");
    await linkPlayerAfterLogin();
    expect(await getCurrentUser()).toMatchObject({ canonicalId: "020", approved: true });
  });

  it("never trusts an unconfirmed email, even a listed one", async () => {
    signInAs("listed@example.com", false);
    expect((await linkPlayerAfterLogin()).ok).toBe(false);
  });

  it("holds a stranger and refuses every way around it", async () => {
    signInAs("stranger@example.com");
    await linkPlayerAfterLogin();
    await linkPlayerAfterLogin();
    const id = String(ownRow("stranger@example.com")?.canonical_id);
    expect((await getCurrentUser())?.approved).toBe(false);
    for (const attempt of [
      completeOnboarding("X", "Cy Okafor", null), postChatMessage("hi"), checkInSelf("g"), cancelSelfCheckIn("g"),
      approveMember(id), restoreMember(id), addAllowedEmails("stranger@example.com"),
    ]) {
      expect((await attempt).ok).toBe(false);
    }
    expect(db.players!.find((p) => p.canonical_id === "017")?.auth_user_id).toBeNull();
    expect(ownRow("stranger@example.com")?.status).toBe("provisional");
  });

  it("holds everyone unlisted if the list can't be read", async () => {
    allowlistMissing = true;
    signInAs("listed@example.com");
    await linkPlayerAfterLogin();
    expect((await getCurrentUser())?.approved).toBe(false);
    expect(await listAllowedEmails()).toBeNull();
  });
});

describe("admin decisions", () => {
  beforeEach(async () => {
    signInAs("new@example.com");
    await linkPlayerAfterLogin();
    signInAs("admin@example.com");
  });

  it("approves someone waiting, who can then finish signing up", async () => {
    expect((await listMembers()).filter((m) => m.isPending).map((m) => m.email)).toEqual(["new@example.com"]);
    expect(await approveMember(String(ownRow("new@example.com")?.canonical_id))).toEqual({ ok: true });
    signInAs("new@example.com");
    expect(await completeOnboarding("New", "Dee Brandnew", null)).toEqual({ ok: true });
    expect(await getCurrentUser()).toMatchObject({ approved: true, onboardingCompleted: true });
  });

  it("lets in someone waiting once their email is added to the list", async () => {
    expect(await addAllowedEmails("New <New@Example.com>")).toEqual({ ok: true, added: 1, approved: 1 });
  });

  it("keeps a declined person out, even if they log in again", async () => {
    await removeMember(String(ownRow("new@example.com")?.canonical_id));
    await addAllowedEmails("new@example.com");
    signInAs("new@example.com");
    await linkPlayerAfterLogin();
    expect(await getCurrentUser()).toBeNull();
    expect((await completeOnboarding("New", "Dee Brandnew", null)).ok).toBe(false);
  });
});
