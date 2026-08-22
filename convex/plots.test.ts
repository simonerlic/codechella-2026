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

test("unauthenticated create/get/listMine fail", async () => {
  const t = testConvex();
  await expect(
    t.mutation(api.plots.createFromApp, { prompt: "saturday outside" }),
  ).rejects.toThrow("Not authenticated");
  await expect(t.query(api.plots.listMine, {})).rejects.toThrow(
    "Not authenticated",
  );

  const alice = await insertUser(t, "alice");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "saturday outside",
  });
  await expect(t.query(api.plots.get, { plotId })).rejects.toThrow(
    "Not authenticated",
  );
});

test("createFromApp sets plotting, full title, defaults, creator invited", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const prompt = "saturday afternoon something outside please";
  const before = Date.now();
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt,
  });
  const after = Date.now();

  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("plotting");
  expect(view.prompt).toBe(prompt);
  expect(view.title).toBe(prompt);
  expect(view.createdBy).toBe(alice);
  expect(view.durationMin).toBe(120);
  expect(typeof view.threadId).toBe("string");
  expect(view.threadId?.length).toBeGreaterThan(0);
  expect(view.windowStart).toBeGreaterThanOrEqual(before);
  expect(view.windowStart).toBeLessThanOrEqual(after);
  expect(view.windowEnd).toBe(view.windowStart + WEEK_MS);
  expect(view.counts).toEqual({
    invited: 1,
    briefed: 0,
    agreed: 0,
    declined: 0,
  });
  expect(
    Object.prototype.hasOwnProperty.call(view, "busy") ||
      Object.prototype.hasOwnProperty.call(view, "free"),
  ).toBe(false);

  const rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]?.userId).toBe(alice);
  expect(rows[0]?.rsvp).toBe("invited");
  expect(rows[0]?.imessageParticipantId).toBeUndefined();
});

test("get and listMine return the full prompt even if stored title is sliced", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const prompt = "saturday, outside, not dinner";
  const plotId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("plots", {
      prompt,
      title: prompt.slice(0, 24),
      status: "plotting",
      createdBy: alice,
      windowStart: WINDOW_START,
      windowEnd: WINDOW_END,
      durationMin: 120,
      createdAt: Date.now(),
    });
    await ctx.db.insert("plotParticipants", {
      plotId: id,
      userId: alice,
      rsvp: "invited",
      createdAt: Date.now(),
    });
    return id;
  });

  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.prompt).toBe(prompt);
  expect(view.title).toBe(prompt);
  expect(view.title).not.toBe("saturday, outside, not d");

  const mine = await asUser(t, alice).query(api.plots.listMine, {});
  const row = mine.find((plot) => plot._id === plotId);
  expect(row?.title).toBe(prompt);
});

test("createFromApp honors window and durationMin", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "walk",
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
    durationMin: 90,
  });
  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.windowStart).toBe(WINDOW_START);
  expect(view.windowEnd).toBe(WINDOW_END);
  expect(view.durationMin).toBe(90);
  expect(view.title).toBe("walk");
});

test("createFromApp rejects empty prompt and invalid window", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  await expect(
    asUser(t, alice).mutation(api.plots.createFromApp, { prompt: "   " }),
  ).rejects.toThrow("prompt required");
  await expect(
    asUser(t, alice).mutation(api.plots.createFromApp, {
      prompt: "hi",
      windowStart: WINDOW_END,
      windowEnd: WINDOW_START,
    }),
  ).rejects.toThrow("Invalid window");
  await expect(
    asUser(t, alice).mutation(api.plots.createFromApp, {
      prompt: "hi",
      durationMin: 0,
    }),
  ).rejects.toThrow("Invalid durationMin");
});

test("get rejects non-participants and missing plots", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const eve = await insertUser(t, "eve");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "saturday outside",
  });
  await expect(
    asUser(t, eve).query(api.plots.get, { plotId }),
  ).rejects.toThrow("Not a participant");

  const missing = await t.run(async (ctx) => {
    const id = await ctx.db.insert("plots", {
      prompt: "gone",
      status: "plotting",
      createdBy: alice,
      windowStart: WINDOW_START,
      windowEnd: WINDOW_END,
      durationMin: 120,
      createdAt: Date.now(),
    });
    await ctx.db.delete(id);
    return id;
  });
  await expect(
    asUser(t, alice).query(api.plots.get, { plotId: missing }),
  ).rejects.toThrow("Plot not found");
});

test("listMine uses membership, newest first, excludes strangers", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");

  const first = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "first",
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });
  const second = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "second",
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });
  const other = await asUser(t, bob).mutation(api.plots.createFromApp, {
    prompt: "bob only",
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });

  const mine = await asUser(t, alice).query(api.plots.listMine, {});
  expect(mine.map((p) => p._id)).toEqual([second, first]);
  expect(mine.map((p) => p.prompt)).toEqual(["second", "first"]);
  expect(mine.some((p) => p._id === other)).toBe(false);

  const bobMine = await asUser(t, bob).query(api.plots.listMine, {});
  expect(bobMine.map((p) => p._id)).toEqual([other]);
});

test("createFromMessage stores conversationKey, binds creator, leaves remotes unbound", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromMessage, {
    prompt: "saturday, outside",
    conversationKey: "conv-1",
    localParticipantId: "local-alice",
    remoteParticipantIds: ["remote-bob", "remote-carol", "local-alice", "remote-bob"],
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });

  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.conversationKey).toBe("conv-1");
  expect(view.counts.invited).toBe(3);

  const rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
  });
  const byImessage = new Map(
    rows.map((r) => [r.imessageParticipantId, r]),
  );
  expect(byImessage.get("local-alice")?.userId).toBe(alice);
  expect(byImessage.get("remote-bob")?.userId).toBeUndefined();
  expect(byImessage.get("remote-carol")?.userId).toBeUndefined();
  expect(rows.every((r) => r.conversationKey === "conv-1")).toBe(true);
  expect(rows.every((r) => r.rsvp === "invited")).toBe(true);
});

test("createFromMessage reuses a recent matching plotting plot", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const args = {
    prompt: "saturday, outside",
    conversationKey: "conv-reuse",
    localParticipantId: "local-alice",
    remoteParticipantIds: ["remote-bob"],
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  };
  const first = await asUser(t, alice).mutation(
    api.plots.createFromMessage,
    args,
  );
  const second = await asUser(t, alice).mutation(
    api.plots.createFromMessage,
    args,
  );
  expect(second).toBe(first);

  await t.run(async (ctx) => {
    await ctx.db.patch(first, {
      createdAt: Date.now() - 6 * 60 * 1000,
    });
  });
  const third = await asUser(t, alice).mutation(
    api.plots.createFromMessage,
    args,
  );
  expect(third).not.toBe(first);
});

test("createFromApp does not create friendships for a solo creator", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "solo",
  });
  const friends = await asUser(t, alice).query(api.friendships.listMine, {});
  expect(friends).toEqual([]);
});

const SLOT = {
  start: WINDOW_START + 12 * 60 * 60 * 1000,
  end: WINDOW_START + 14 * 60 * 60 * 1000,
};

async function seedPlotWithParticipants(
  t: ReturnType<typeof testConvex>,
  rsvps: Array<{ userId: Id<"users">; rsvp: "invited" | "briefed" | "agreed" | "declined" }>,
  opts: { proposedSlot?: { start: number; end: number } } = {},
): Promise<Id<"plots">> {
  const creator = rsvps[0];
  if (creator === undefined) {
    throw new Error("need a creator");
  }
  const plotId = await asUser(t, creator.userId).mutation(api.plots.createFromApp, {
    prompt: "saturday outside",
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });
  await t.run(async (ctx) => {
    if (opts.proposedSlot !== undefined) {
      await ctx.db.patch(plotId, { proposedSlot: opts.proposedSlot });
    }
    const rows = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
    const creatorRow = rows.find((row) => row.userId === creator.userId);
    if (creatorRow === undefined) {
      throw new Error("creator row missing");
    }
    await ctx.db.patch(creatorRow._id, { rsvp: creator.rsvp });
    for (const other of rsvps.slice(1)) {
      await ctx.db.insert("plotParticipants", {
        plotId,
        userId: other.userId,
        rsvp: other.rsvp,
        createdAt: Date.now(),
      });
    }
  });
  return plotId;
}

test("lock sets lockedSlot and status when every non-declined participant agreed", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await seedPlotWithParticipants(
    t,
    [
      { userId: alice, rsvp: "agreed" },
      { userId: bob, rsvp: "agreed" },
    ],
    { proposedSlot: SLOT },
  );

  await t.mutation(internal.plots.lock, { plotId });

  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("locked");
  expect(view.lockedSlot).toEqual(SLOT);
  expect(view.proposedSlot).toEqual(SLOT);
  expect(view.counts).toEqual({
    invited: 0,
    briefed: 0,
    agreed: 2,
    declined: 0,
  });

  const mine = await asUser(t, bob).query(api.plots.listMine, {});
  expect(mine).toHaveLength(1);
  expect(mine[0]?.status).toBe("locked");
  expect(mine[0]?.lockedSlot).toEqual(SLOT);
  expect(mine[0]?.counts.agreed).toBe(2);
});

test("lock rejects until every non-declined participant agreed", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await seedPlotWithParticipants(t, [
    { userId: alice, rsvp: "agreed" },
    { userId: bob, rsvp: "briefed" },
  ]);
  await expect(t.mutation(internal.plots.lock, { plotId })).rejects.toThrow(
    "No proposed slot",
  );

  await t.run(async (ctx) => {
    await ctx.db.patch(plotId, { proposedSlot: SLOT });
  });
  await expect(t.mutation(internal.plots.lock, { plotId })).rejects.toThrow(
    "Not all non-declined participants agreed",
  );

  await t.run(async (ctx) => {
    const rows = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
    for (const row of rows) {
      if (row.userId === bob) {
        await ctx.db.patch(row._id, { rsvp: "agreed" });
      }
    }
  });
  await t.mutation(internal.plots.lock, { plotId });
  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("locked");
  expect(view.lockedSlot).toEqual(SLOT);
});

test("lock ignores declined participants and blocks unbound invited", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await seedPlotWithParticipants(
    t,
    [
      { userId: alice, rsvp: "agreed" },
      { userId: bob, rsvp: "declined" },
    ],
    { proposedSlot: SLOT },
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("plotParticipants", {
      plotId,
      conversationKey: "conv-1",
      imessageParticipantId: "remote-unbound",
      rsvp: "invited",
      createdAt: Date.now(),
    });
  });
  await expect(t.mutation(internal.plots.lock, { plotId })).rejects.toThrow(
    "Not all non-declined participants agreed",
  );

  await t.run(async (ctx) => {
    const rows = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
    const unbound = rows.find((row) => row.imessageParticipantId === "remote-unbound");
    if (unbound === undefined) {
      throw new Error("unbound row missing");
    }
    await ctx.db.patch(unbound._id, { rsvp: "declined" });
  });
  await t.mutation(internal.plots.lock, { plotId });
  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("locked");
  expect(view.lockedSlot).toEqual(SLOT);
  expect(view.counts).toEqual({
    invited: 0,
    briefed: 0,
    agreed: 1,
    declined: 2,
  });
});

test("lock rejects cancelled and already locked plots", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const plotId = await seedPlotWithParticipants(
    t,
    [{ userId: alice, rsvp: "agreed" }],
    { proposedSlot: SLOT },
  );
  await asUser(t, alice).mutation(api.plots.cancel, { plotId });
  await expect(t.mutation(internal.plots.lock, { plotId })).rejects.toThrow(
    "Plot is not plotting",
  );

  const lockedId = await seedPlotWithParticipants(
    t,
    [{ userId: alice, rsvp: "agreed" }],
    { proposedSlot: SLOT },
  );
  await t.mutation(internal.plots.lock, { plotId: lockedId });
  await expect(
    t.mutation(internal.plots.lock, { plotId: lockedId }),
  ).rejects.toThrow("Plot is not plotting");
});

test("creator cancel while plotting; get and listMine return cancelled", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await seedPlotWithParticipants(t, [
    { userId: alice, rsvp: "briefed" },
    { userId: bob, rsvp: "invited" },
  ]);

  await asUser(t, alice).mutation(api.plots.cancel, { plotId });

  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("cancelled");
  expect(view.lockedSlot).toBeUndefined();
  expect(view.counts).toEqual({
    invited: 1,
    briefed: 1,
    agreed: 0,
    declined: 0,
  });

  const mine = await asUser(t, alice).query(api.plots.listMine, {});
  expect(mine.map((p) => p.status)).toEqual(["cancelled"]);
});

test("cancel is creator-only while plotting, not after lock", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await seedPlotWithParticipants(
    t,
    [
      { userId: alice, rsvp: "agreed" },
      { userId: bob, rsvp: "agreed" },
    ],
    { proposedSlot: SLOT },
  );

  await expect(t.mutation(api.plots.cancel, { plotId })).rejects.toThrow(
    "Not authenticated",
  );
  await expect(
    asUser(t, bob).mutation(api.plots.cancel, { plotId }),
  ).rejects.toThrow("Only the creator can cancel");

  await t.mutation(internal.plots.lock, { plotId });
  await expect(
    asUser(t, alice).mutation(api.plots.cancel, { plotId }),
  ).rejects.toThrow("Plot is not plotting");

  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("locked");
  expect(view.lockedSlot).toEqual(SLOT);
});

test("cancel rejects missing plots and already cancelled", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const missing = await t.run(async (ctx) => {
    const id = await ctx.db.insert("plots", {
      prompt: "gone",
      status: "plotting",
      createdBy: alice,
      windowStart: WINDOW_START,
      windowEnd: WINDOW_END,
      durationMin: 120,
      createdAt: Date.now(),
    });
    await ctx.db.delete(id);
    return id;
  });
  await expect(
    asUser(t, alice).mutation(api.plots.cancel, { plotId: missing }),
  ).rejects.toThrow("Plot not found");

  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "walk",
  });
  await asUser(t, alice).mutation(api.plots.cancel, { plotId });
  await expect(
    asUser(t, alice).mutation(api.plots.cancel, { plotId }),
  ).rejects.toThrow("Plot is not plotting");
});

test("dismissMine hides cancelled from listMine for that user only", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await seedPlotWithParticipants(t, [
    { userId: alice, rsvp: "briefed" },
    { userId: bob, rsvp: "invited" },
  ]);
  await asUser(t, alice).mutation(api.plots.cancel, { plotId });

  await expect(t.mutation(api.plots.dismissMine, { plotId })).rejects.toThrow(
    "Not authenticated",
  );
  await asUser(t, alice).mutation(api.plots.dismissMine, { plotId });
  await asUser(t, alice).mutation(api.plots.dismissMine, { plotId });

  const aliceMine = await asUser(t, alice).query(api.plots.listMine, {});
  expect(aliceMine.map((p) => p._id)).toEqual([]);
  const bobMine = await asUser(t, bob).query(api.plots.listMine, {});
  expect(bobMine.map((p) => p._id)).toEqual([plotId]);
  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.status).toBe("cancelled");
});

test("dismissMine works on locked, rejects plotting and strangers", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plottingId = await seedPlotWithParticipants(t, [
    { userId: alice, rsvp: "briefed" },
  ]);
  await expect(
    asUser(t, alice).mutation(api.plots.dismissMine, { plotId: plottingId }),
  ).rejects.toThrow("Plot is still plotting");
  await expect(
    asUser(t, bob).mutation(api.plots.dismissMine, { plotId: plottingId }),
  ).rejects.toThrow("Not a participant");

  const lockedId = await seedPlotWithParticipants(
    t,
    [
      { userId: alice, rsvp: "agreed" },
      { userId: bob, rsvp: "agreed" },
    ],
    { proposedSlot: SLOT },
  );
  await t.mutation(internal.plots.lock, { plotId: lockedId });
  await asUser(t, bob).mutation(api.plots.dismissMine, { plotId: lockedId });
  const bobMine = await asUser(t, bob).query(api.plots.listMine, {});
  expect(bobMine.map((p) => p._id)).toEqual([]);
  const aliceMine = await asUser(t, alice).query(api.plots.listMine, {});
  expect(aliceMine.map((p) => p._id)).toContain(lockedId);
});

test("createFromApp stores optional place and setPlace updates it", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "saturday outside",
    place: "  dolores park  ",
  });
  let view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.place).toBe("dolores park");

  await asUser(t, alice).mutation(api.plots.setPlace, {
    plotId,
    place: "my place",
  });
  view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.place).toBe("my place");

  await asUser(t, alice).mutation(api.plots.setPlace, { plotId, place: "   " });
  view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.place).toBeUndefined();

  const long = "x".repeat(100);
  await asUser(t, alice).mutation(api.plots.setPlace, { plotId, place: long });
  view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(view.place).toBe("x".repeat(80));

  await expect(
    asUser(t, bob).mutation(api.plots.setPlace, {
      plotId,
      place: "nope",
    }),
  ).rejects.toThrow("Only the creator can set place");
});

test("setPlace rejects when not plotting", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "walk",
    place: "the park",
  });
  await asUser(t, alice).mutation(api.plots.cancel, { plotId });
  await expect(
    asUser(t, alice).mutation(api.plots.setPlace, {
      plotId,
      place: "elsewhere",
    }),
  ).rejects.toThrow("Plot is not plotting");
});
