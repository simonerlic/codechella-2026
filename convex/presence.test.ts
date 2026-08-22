/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const DOWN_TTL_MS = 45 * 60 * 1000;
const GEOHASH = "9q8yy";

function asUser(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  sessionId = "session",
) {
  return t.withIdentity({ subject: `${userId}|${sessionId}` });
}

async function insertUser(
  t: ReturnType<typeof convexTest>,
  authSubject: string,
  displayName: string,
): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      authSubject,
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

async function insertFriendship(
  t: ReturnType<typeof convexTest>,
  a: Id<"users">,
  b: Id<"users">,
): Promise<void> {
  await t.run(async (ctx) => {
    const plotId = await ctx.db.insert("plots", {
      prompt: "test",
      status: "plotting",
      createdBy: a,
      windowStart: 0,
      windowEnd: 1,
      durationMin: 120,
      createdAt: Date.now(),
    });
    const [userA, userB] = a < b ? [a, b] : [b, a];
    await ctx.db.insert("friendships", {
      userA,
      userB,
      viaPlotId: plotId,
      createdAt: Date.now(),
    });
  });
}

test("unauthenticated setDown / setUp / listDownFriends fail", async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.mutation(api.presence.setDown, { geohash: GEOHASH }),
  ).rejects.toThrow("Not authenticated");
  await expect(t.mutation(api.presence.setUp, {})).rejects.toThrow(
    "Not authenticated",
  );
  await expect(t.query(api.presence.listDownFriends, {})).rejects.toThrow(
    "Not authenticated",
  );
});

test("setDown rejects empty geohash", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  await expect(
    asUser(t, alice).mutation(api.presence.setDown, { geohash: "" }),
  ).rejects.toThrow("geohash required");
  await expect(
    asUser(t, alice).mutation(api.presence.setDown, { geohash: "   " }),
  ).rejects.toThrow("geohash required");
});

test("setDown upserts one row for the caller with 45min TTL", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  const before = Date.now();
  const first = await asUser(t, alice).mutation(api.presence.setDown, {
    geohash: GEOHASH,
  });
  const after = Date.now();
  expect(first.expiresAt).toBeGreaterThanOrEqual(before + DOWN_TTL_MS);
  expect(first.expiresAt).toBeLessThanOrEqual(after + DOWN_TTL_MS);

  const second = await asUser(t, alice).mutation(api.presence.setDown, {
    geohash: "9q8yz",
  });
  expect(second.expiresAt).toBeGreaterThanOrEqual(first.expiresAt);

  const rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("presence")
      .withIndex("by_user", (q) => q.eq("userId", alice))
      .take(8);
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]?.userId).toBe(alice);
  expect(rows[0]?.geohash).toBe("9q8yz");
  expect("lat" in (rows[0] ?? {})).toBe(false);
  expect("lng" in (rows[0] ?? {})).toBe(false);
});

test("setUp deletes the caller's presence only", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  const bob = await insertUser(t, "apple.bob", "bob");
  await asUser(t, alice).mutation(api.presence.setDown, { geohash: GEOHASH });
  await asUser(t, bob).mutation(api.presence.setDown, { geohash: "9q8yy" });
  await asUser(t, alice).mutation(api.presence.setUp, {});

  const remaining = await t.run(async (ctx) => {
    const a = await ctx.db
      .query("presence")
      .withIndex("by_user", (q) => q.eq("userId", alice))
      .unique();
    const b = await ctx.db
      .query("presence")
      .withIndex("by_user", (q) => q.eq("userId", bob))
      .unique();
    return { a, b };
  });
  expect(remaining.a).toBeNull();
  expect(remaining.b?.userId).toBe(bob);
});

test("listDownFriends is empty without friendship edges", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  const bob = await insertUser(t, "apple.bob", "bob");
  await asUser(t, bob).mutation(api.presence.setDown, { geohash: GEOHASH });
  const listed = await asUser(t, alice).query(api.presence.listDownFriends, {});
  expect(listed).toEqual([]);
});

test("listDownFriends returns unexpired friends only, never strangers", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  const bob = await insertUser(t, "apple.bob", "bob");
  const carol = await insertUser(t, "apple.carol", "carol");
  const dave = await insertUser(t, "apple.dave", "dave");
  await insertFriendship(t, alice, bob);
  await insertFriendship(t, alice, dave);

  await asUser(t, bob).mutation(api.presence.setDown, { geohash: "9q8yy" });
  await asUser(t, carol).mutation(api.presence.setDown, { geohash: "9q8zz" });
  await t.run(async (ctx) => {
    await ctx.db.insert("presence", {
      userId: dave,
      geohash: "9q8xx",
      expiresAt: Date.now() - 1000,
      updatedAt: Date.now() - 60_000,
    });
  });

  const listed = await asUser(t, alice).query(api.presence.listDownFriends, {});
  expect(listed).toHaveLength(1);
  expect(listed[0]?.userId).toBe(bob);
  expect(listed[0]?.displayName).toBe("bob");
  expect(listed[0]?.geohash).toBe("9q8yy");
  expect(listed.map((row) => row.userId)).not.toContain(carol);
  expect(listed.map((row) => row.geohash)).not.toContain("9q8zz");
  expect(listed.map((row) => row.userId)).not.toContain(dave);
});

test("identity.subject is not treated as users.authSubject", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  const asAppleSub = t.withIdentity({ subject: "apple.alice" });
  await expect(
    asAppleSub.mutation(api.presence.setDown, { geohash: GEOHASH }),
  ).rejects.toThrow("Not authenticated");
  await asUser(t, alice).mutation(api.presence.setDown, { geohash: GEOHASH });
});

test("purgeExpiredPresence deletes expired rows only", async () => {
  const t = convexTest(schema, modules);
  const alice = await insertUser(t, "apple.alice", "alice");
  const bob = await insertUser(t, "apple.bob", "bob");
  const now = Date.now();
  await t.run(async (ctx) => {
    await ctx.db.insert("presence", {
      userId: alice,
      geohash: GEOHASH,
      expiresAt: now - 1,
      updatedAt: now - 60_000,
    });
    await ctx.db.insert("presence", {
      userId: bob,
      geohash: "9q8yz",
      expiresAt: now + DOWN_TTL_MS,
      updatedAt: now,
    });
  });

  const result = await t.mutation(internal.presence.purgeExpiredPresence, {});
  expect(result.deleted).toBe(1);

  const remaining = await t.run(async (ctx) => {
    const a = await ctx.db
      .query("presence")
      .withIndex("by_user", (q) => q.eq("userId", alice))
      .unique();
    const b = await ctx.db
      .query("presence")
      .withIndex("by_user", (q) => q.eq("userId", bob))
      .unique();
    return { a, b };
  });
  expect(remaining.a).toBeNull();
  expect(remaining.b?.userId).toBe(bob);
});
