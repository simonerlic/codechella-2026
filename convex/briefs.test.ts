/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const WINDOW_START = 1_700_000_000_000;
const WINDOW_END = WINDOW_START + WEEK_MS;

function asUser(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  sessionId = "session",
) {
  return t.withIdentity({ subject: `${userId}|${sessionId}` });
}

async function insertUser(
  t: ReturnType<typeof convexTest>,
  displayName: string,
): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      authSubject: displayName,
      displayName,
      impPersona: "",
      vibeTags: [],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "lime",
      setupComplete: true,
      createdAt: Date.now(),
    });
  });
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
    busy: [{ start: WINDOW_START + 3_600_000, end: WINDOW_START + 7_200_000 }],
    free: [{ start: WINDOW_START + 7_200_000, end: WINDOW_END }],
    constraints: { noMornings: true, notes: "prefers late" },
    vibeTags: ["walk", "outside"] as Array<"walk" | "outside">,
    source: "deviceImp" as const,
    ...overrides,
  };
}

test("unauthenticated upsert / getMine fail", async () => {
  const t = convexTest(schema, modules);
  await expect(t.mutation(api.briefs.upsert, payload())).rejects.toThrow(
    "Not authenticated",
  );
  await expect(t.query(api.briefs.getMine, {})).rejects.toThrow(
    "Not authenticated",
  );
});

test("upsert replaces in place and getMine is caller only", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");

  const first = await asUser(t, alice).mutation(api.briefs.upsert, payload());
  expect(first.userId).toBe(alice);
  expect(first.source).toBe("deviceImp");
  expect(first.constraints.notes).toBe("prefers late");
  expect(first.constraints.noMornings).toBe(true);

  const second = await asUser(t, alice).mutation(
    api.briefs.upsert,
    payload({
      source: "manual",
      constraints: { notes: "tapped the grid" },
      busy: [],
      free: [{ start: WINDOW_START, end: WINDOW_END }],
    }),
  );
  expect(second._id).toBe(first._id);
  expect(second.source).toBe("manual");
  expect(second.constraints.notes).toBe("tapped the grid");

  const rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("briefs")
      .withIndex("by_user", (q) => q.eq("userId", alice))
      .take(8);
  });
  expect(rows).toHaveLength(1);

  const mine = await asUser(t, alice).query(api.briefs.getMine, {});
  expect(mine?._id).toBe(first._id);

  const bobs = await asUser(t, bob).query(api.briefs.getMine, {});
  expect(bobs).toBeNull();
});

test("upsert rejects inverted window and drops invalid intervals", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "alice");

  await expect(
    asUser(t, alice).mutation(
      api.briefs.upsert,
      payload({ windowEnd: WINDOW_START }),
    ),
  ).rejects.toThrow("windowEnd must be after windowStart");

  const saved = await asUser(t, alice).mutation(
    api.briefs.upsert,
    payload({
      busy: [
        { start: WINDOW_START + 1, end: WINDOW_START },
        { start: WINDOW_START + 1_000, end: WINDOW_START + 2_000 },
        { start: WINDOW_START + 1_500, end: WINDOW_START + 3_000 },
      ],
      constraints: { notes: "   " },
    }),
  );
  expect(saved.busy).toEqual([
    { start: WINDOW_START + 1_000, end: WINDOW_START + 3_000 },
  ]);
  expect(saved.constraints.notes).toBeUndefined();
});
