/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import {
  expandStandingBusy,
  sanitizeStandingBusy,
  subtractBusy,
} from "./standing";

const modules = import.meta.glob("./**/*.ts");

/** Friday 2026-08-21 in America/Los_Angeles (PDT, UTC-7). */
function fridayPdt(hour: number, minute = 0): number {
  return Date.UTC(2026, 7, 21, 7 + hour, minute, 0, 0);
}

function asUser(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  sessionId = "session",
) {
  return t.withIdentity({ subject: `${userId}|${sessionId}` });
}

test("sanitizeStandingBusy drops invalid days and empty ranges", () => {
  expect(
    sanitizeStandingBusy([
      { days: [1, 1, 8, -1, 5], startMin: 17 * 60, endMin: 24 * 60 },
      { days: [2], startMin: 60, endMin: 60 },
      { days: [], startMin: 0, endMin: 60 },
      { days: [3], startMin: 1440, endMin: 60 },
      { days: [3], startMin: 0, endMin: 0 },
      { days: [3], startMin: 0, endMin: 1441 },
    ]),
  ).toEqual([{ days: [1, 5], startMin: 1020, endMin: 1440 }]);
});

test("sanitizeStandingBusy keeps overnight wraps and caps at 8", () => {
  expect(
    sanitizeStandingBusy([
      { days: [5], startMin: 22 * 60, endMin: 2 * 60 },
    ]),
  ).toEqual([{ days: [5], startMin: 1320, endMin: 120 }]);

  const nine = Array.from({ length: 9 }, (_, i) => ({
    days: [i % 7],
    startMin: 8 * 60,
    endMin: 9 * 60,
  }));
  expect(sanitizeStandingBusy(nine)).toHaveLength(8);
});

test("expandStandingBusy blocks weekday evenings in the window", () => {
  const blocks = [
    { days: [1, 2, 3, 4, 5], startMin: 17 * 60, endMin: 24 * 60 },
  ];
  const busy = expandStandingBusy(
    blocks,
    fridayPdt(0),
    fridayPdt(24),
    "America/Los_Angeles",
  );
  expect(busy).toEqual([{ start: fridayPdt(17), end: fridayPdt(24) }]);
});

test("expandStandingBusy wraps past midnight", () => {
  const busy = expandStandingBusy(
    [{ days: [5], startMin: 22 * 60, endMin: 2 * 60 }],
    fridayPdt(0),
    fridayPdt(24) + 2 * 60 * 60 * 1000,
    "America/Los_Angeles",
  );
  expect(busy).toEqual([
    { start: fridayPdt(22), end: fridayPdt(24) + 2 * 60 * 60 * 1000 },
  ]);
});

test("expandStandingBusy includes overnight wrap spilling into the window", () => {
  const busy = expandStandingBusy(
    [{ days: [4], startMin: 22 * 60, endMin: 2 * 60 }],
    fridayPdt(0),
    fridayPdt(24),
    "America/Los_Angeles",
  );
  expect(busy).toEqual([{ start: fridayPdt(0), end: fridayPdt(2) }]);
});

test("subtractBusy cuts standing intervals out of free windows", () => {
  const free = [{ start: fridayPdt(12), end: fridayPdt(24) }];
  const busy = [{ start: fridayPdt(17), end: fridayPdt(24) }];
  expect(subtractBusy(free, busy)).toEqual([
    { start: fridayPdt(12), end: fridayPdt(17) },
  ]);
});

test("solver honors standingBusy even when free covers the evening", async () => {
  const t = convexTest(schema, modules);
  const windowStart = fridayPdt(0);
  const windowEnd = fridayPdt(24);

  const seeded = await t.run(async (ctx) => {
    const alice = await ctx.db.insert("users", {
      authSubject: "alice",
      displayName: "alice",
      impPersona: "test",
      vibeTags: ["anything"],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "lime",
      setupComplete: true,
      standingBusy: [
        { days: [1, 2, 3, 4, 5], startMin: 17 * 60, endMin: 24 * 60 },
      ],
      createdAt: windowStart,
    });
    const bob = await ctx.db.insert("users", {
      authSubject: "bob",
      displayName: "bob",
      impPersona: "test",
      vibeTags: ["anything"],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "hot",
      setupComplete: true,
      createdAt: windowStart,
    });
    const plotId = await ctx.db.insert("plots", {
      prompt: "friday, outside",
      title: "friday, outside",
      status: "plotting",
      createdBy: alice,
      windowStart,
      windowEnd,
      durationMin: 120,
      createdAt: windowStart,
    });
    for (const userId of [alice, bob]) {
      await ctx.db.insert("plotParticipants", {
        plotId,
        userId,
        rsvp: "briefed",
        createdAt: windowStart,
      });
      await ctx.db.insert("briefs", {
        userId,
        windowStart,
        windowEnd,
        busy: [],
        free: [{ start: windowStart, end: windowEnd }],
        constraints: {},
        vibeTags: ["anything"],
        source: "manual",
        updatedAt: windowStart,
      });
    }
    return { plotId, alice };
  });

  const slots = await asUser(t, seeded.alice).query(api.solver.slotsForPlot, {
    plotId: seeded.plotId,
  });
  expect(slots.every((slot) => slot.end <= fridayPdt(17))).toBe(true);
  expect(slots[0]).toEqual({ start: fridayPdt(0), end: fridayPdt(2) });
});

test("updateImp stores standingBusy and briefs.upsert unions it", async () => {
  const t = convexTest(schema, modules);
  const alice = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      authSubject: "alice",
      displayName: "alice",
      impPersona: "blunt",
      vibeTags: ["walk"],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "lime",
      setupComplete: true,
      createdAt: fridayPdt(0),
    });
  });

  const saved = await asUser(t, alice).mutation(api.users.updateImp, {
    standingBusy: [
      { days: [1, 2, 3, 4, 5], startMin: 17 * 60, endMin: 24 * 60 },
    ],
  });
  expect(saved.standingBusy).toEqual([
    { days: [1, 2, 3, 4, 5], startMin: 1020, endMin: 1440 },
  ]);

  const brief = await asUser(t, alice).mutation(api.briefs.upsert, {
    windowStart: fridayPdt(0),
    windowEnd: fridayPdt(24),
    busy: [],
    free: [{ start: fridayPdt(0), end: fridayPdt(24) }],
    constraints: {},
    vibeTags: ["walk"],
    source: "manual",
  });
  expect(brief.busy).toEqual([{ start: fridayPdt(17), end: fridayPdt(24) }]);
  expect(brief.free).toEqual([{ start: fridayPdt(0), end: fridayPdt(17) }]);

  const cleared = await asUser(t, alice).mutation(api.users.updateImp, {
    standingBusy: [],
  });
  expect(cleared.standingBusy).toEqual([]);
});

test("updateImp stores displayName", async () => {
  const t = convexTest(schema, modules);
  const alice = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      authSubject: "alice",
      displayName: "friend",
      impPersona: "blunt",
      vibeTags: ["walk"],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "lime",
      setupComplete: true,
      createdAt: fridayPdt(0),
    });
  });

  const saved = await asUser(t, alice).mutation(api.users.updateImp, {
    displayName: "  Simon  ",
  });
  expect(saved.displayName).toBe("Simon");
  expect(saved.name).toBe("Simon");

  await expect(
    asUser(t, alice).mutation(api.users.updateImp, { displayName: "   " }),
  ).rejects.toThrow("name required");
});

test("generateAvatarUploadUrl requires auth", async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.mutation(api.users.generateAvatarUploadUrl, {}),
  ).rejects.toThrow("Not authenticated");
});

test("updateImp truncates standingBusy to 8 blocks", async () => {
  const t = convexTest(schema, modules);
  const alice = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      authSubject: "alice",
      displayName: "alice",
      impPersona: "blunt",
      vibeTags: ["walk"],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "lime",
      setupComplete: true,
      createdAt: fridayPdt(0),
    });
  });

  const saved = await asUser(t, alice).mutation(api.users.updateImp, {
    standingBusy: Array.from({ length: 9 }, (_, i) => ({
      days: [i % 7],
      startMin: i * 60,
      endMin: i * 60 + 30,
    })),
  });
  expect(saved.standingBusy).toHaveLength(8);
});
