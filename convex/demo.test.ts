/// <reference types="vite/client" />
import agentTest from "@convex-dev/agent/test";
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function testConvex() {
  const t = convexTest(schema, modules);
  agentTest.register(t);
  return t;
}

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
      impPersona: "blunt",
      vibeTags: ["outside"],
      shareEventNames: false,
      timeZone: "America/Vancouver",
      avatarColor: "lime",
      setupComplete: true,
      createdAt: Date.now(),
    });
  });
}

test("seed rejects a missing user", async () => {
  const t = testConvex();
  const missing = await insertUser(t, "ghost");
  await t.run(async (ctx) => {
    await ctx.db.delete(missing);
  });
  await expect(
    t.mutation(internal.demo.seed, { userId: missing }),
  ).rejects.toThrow("User not found");
});

test("seed attaches plots, thread, and down friends to the target user", async () => {
  const t = testConvex();
  const simon = await insertUser(t, "simon");
  const eve = await insertUser(t, "eve");

  const result = await t.mutation(internal.demo.seed, { userId: simon });
  expect(result.friendIds).toHaveLength(3);
  expect(result.downCount).toBe(2);
  expect(result.geohashAnchor.length).toBe(6);

  const mine = await asUser(t, simon).query(api.plots.listMine, {});
  expect(mine.map((plot) => plot.status).sort()).toEqual(["locked", "plotting"]);
  const locked = mine.find((plot) => plot.status === "locked");
  expect(locked?.prompt).toBe("saturday, outside, not dinner");
  expect(locked?.place).toBe("kits beach");
  expect(locked?.lockedActivity).toBe("walk");
  expect(locked?.lockedSlot).toEqual(locked?.proposedSlot);
  expect(locked?.counts).toEqual({
    invited: 0,
    briefed: 0,
    agreed: 4,
    declined: 0,
  });

  const plotting = mine.find((plot) => plot.status === "plotting");
  expect(plotting?.prompt).toBe("tonight, cheap, walk");
  expect(plotting?.proposedSlot).toBeDefined();

  const eveMine = await asUser(t, eve).query(api.plots.listMine, {});
  expect(eveMine).toEqual([]);

  const thread = await asUser(t, simon).query(api.convoy.listThread, {
    plotId: result.lockedPlotId,
  });
  expect(thread.messages.length).toBeGreaterThanOrEqual(6);
  expect(thread.messages.some((row) => row.agentName === "your imp")).toBe(
    true,
  );
  expect(thread.messages.some((row) => row.agentName === "maya's imp")).toBe(
    true,
  );
  expect(
    thread.messages.some((row) => row.text.toLowerCase().includes("solver")),
  ).toBe(true);

  const down = await asUser(t, simon).query(api.presence.listDownFriends, {});
  expect(down).toHaveLength(2);
  expect(down.map((row) => row.displayName).sort()).toEqual(["maya", "nico"]);
  for (const friend of down) {
    expect(friend.geohash.length).toBe(6);
    expect(friend.geohash).not.toBe(result.geohashAnchor);
  }
  expect(down[0]?.geohash).not.toBe(down[1]?.geohash);

  const eveDown = await asUser(t, eve).query(api.presence.listDownFriends, {});
  expect(eveDown).toEqual([]);

  const presenceRows = await t.run(async (ctx) => {
    const out = [];
    for (const friendId of result.friendIds) {
      const row = await ctx.db
        .query("presence")
        .withIndex("by_user", (q) => q.eq("userId", friendId))
        .unique();
      if (row !== null) {
        out.push(row);
      }
    }
    return out;
  });
  expect(presenceRows).toHaveLength(2);
  for (const row of presenceRows) {
    expect(
      Object.prototype.hasOwnProperty.call(row, "lat") ||
        Object.prototype.hasOwnProperty.call(row, "lng") ||
        Object.prototype.hasOwnProperty.call(row, "latitude") ||
        Object.prototype.hasOwnProperty.call(row, "longitude"),
    ).toBe(false);
  }

  const people = await asUser(t, simon).query(
    api.plotParticipants.listForPlot,
    { plotId: result.lockedPlotId },
  );
  expect(people.every((row) => row.userId !== undefined)).toBe(true);
  expect(people.map((row) => row.displayName).sort()).toEqual([
    "jules",
    "maya",
    "nico",
    "simon",
  ]);
});

test("seed is idempotent and refreshes presence TTL", async () => {
  const t = testConvex();
  const simon = await insertUser(t, "simon");
  const first = await t.mutation(internal.demo.seed, { userId: simon });

  await t.run(async (ctx) => {
    for (const friendId of first.friendIds) {
      const row = await ctx.db
        .query("presence")
        .withIndex("by_user", (q) => q.eq("userId", friendId))
        .unique();
      if (row !== null) {
        await ctx.db.patch(row._id, { expiresAt: Date.now() + 1000 });
      }
    }
  });

  const second = await t.mutation(internal.demo.seed, { userId: simon });
  expect(second.lockedPlotId).toBe(first.lockedPlotId);
  expect(second.plottingPlotId).toBe(first.plottingPlotId);
  expect(second.friendIds).toEqual(first.friendIds);

  const mine = await asUser(t, simon).query(api.plots.listMine, {});
  expect(mine).toHaveLength(2);

  const thread = await asUser(t, simon).query(api.convoy.listThread, {
    plotId: first.lockedPlotId,
  });
  const again = await asUser(t, simon).query(api.convoy.listThread, {
    plotId: second.lockedPlotId,
  });
  expect(again.messages.length).toBe(thread.messages.length);

  const down = await asUser(t, simon).query(api.presence.listDownFriends, {});
  expect(down).toHaveLength(2);
  for (const friend of down) {
    expect(friend.expiresAt).toBeGreaterThan(Date.now() + 40 * 60 * 1000);
  }
});

test("seed honors an anchor geohash", async () => {
  const t = testConvex();
  const simon = await insertUser(t, "simon");
  const result = await t.mutation(internal.demo.seed, {
    userId: simon,
    geohash: "9q8yy",
  });
  expect(result.geohashAnchor.startsWith("9q8yy")).toBe(true);
  expect(result.geohashAnchor.length).toBe(6);
  const down = await asUser(t, simon).query(api.presence.listDownFriends, {});
  expect(down).toHaveLength(2);
  for (const friend of down) {
    expect(friend.geohash.startsWith("9q8")).toBe(true);
    expect(friend.geohash.length).toBe(6);
  }
});
