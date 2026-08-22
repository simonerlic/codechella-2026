/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

/** Saturday 2026-08-22 in America/Los_Angeles (PDT, UTC-7). */
function pdt(hour: number, minute = 0): number {
  return Date.UTC(2026, 7, 22, 7 + hour, minute, 0, 0);
}

const WINDOW_START = pdt(0);
const WINDOW_END = pdt(24);
const DURATION_MIN = 120;

type Rsvp = "invited" | "briefed" | "agreed" | "declined";

type SeedUser = {
  subject: string;
  timeZone?: string;
  rsvp: Rsvp;
  free?: { start: number; end: number }[];
  busy?: { start: number; end: number }[];
  noMornings?: boolean;
  omitBrief?: boolean;
};

type Seeded = {
  plotId: Id<"plots">;
  userIds: Record<string, Id<"users">>;
};

/** Convex Auth identity.subject is `userId|sessionId`, not Apple sub. */
function asUser(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  sessionId = "session",
) {
  return t.withIdentity({ subject: `${userId}|${sessionId}` });
}

async function seedPlot(
  t: ReturnType<typeof convexTest>,
  users: SeedUser[],
  opts?: { durationMin?: number; createdBySubject?: string },
): Promise<Seeded> {
  return await t.run(async (ctx) => {
    const userIds: Record<string, Id<"users">> = {};
    const now = WINDOW_START;
    for (const u of users) {
      userIds[u.subject] = await ctx.db.insert("users", {
        authSubject: u.subject,
        displayName: u.subject,
        impPersona: "test",
        vibeTags: ["anything"],
        shareEventNames: false,
        timeZone: u.timeZone ?? "America/Los_Angeles",
        avatarColor: "lime",
        setupComplete: true,
        createdAt: now,
      });
    }
    const creatorSubject = opts?.createdBySubject ?? users[0].subject;
    const plotId = await ctx.db.insert("plots", {
      prompt: "saturday, outside",
      title: "saturday, outside",
      status: "plotting",
      createdBy: userIds[creatorSubject],
      windowStart: WINDOW_START,
      windowEnd: WINDOW_END,
      durationMin: opts?.durationMin ?? DURATION_MIN,
      createdAt: now,
    });
    for (const u of users) {
      const userId = userIds[u.subject];
      await ctx.db.insert("plotParticipants", {
        plotId,
        userId,
        rsvp: u.rsvp,
        createdAt: now,
      });
      if (u.omitBrief) {
        continue;
      }
      await ctx.db.insert("briefs", {
        userId,
        windowStart: WINDOW_START,
        windowEnd: WINDOW_END,
        busy: u.busy ?? [],
        free: u.free ?? [],
        constraints: { noMornings: u.noMornings },
        vibeTags: ["anything"],
        source: "manual",
        updatedAt: now,
      });
    }
    return { plotId, userIds };
  });
}

test("two overlapping briefs yield packed earliest slots", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
    {
      subject: "bob",
      rsvp: "agreed",
      free: [{ start: pdt(15), end: pdt(19) }],
    },
  ]);

  const slots = await asUser(t, userIds.alice).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([{ start: pdt(15), end: pdt(17) }]);
});

test("noMornings strips time before local noon", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      timeZone: "America/Los_Angeles",
      noMornings: true,
      free: [{ start: WINDOW_START, end: WINDOW_END }],
    },
    {
      subject: "bob",
      rsvp: "briefed",
      timeZone: "America/Los_Angeles",
      free: [{ start: WINDOW_START, end: WINDOW_END }],
    },
  ]);

  const slots = await asUser(t, userIds.alice).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([
    { start: pdt(12), end: pdt(14) },
    { start: pdt(14), end: pdt(16) },
    { start: pdt(16), end: pdt(18) },
    { start: pdt(18), end: pdt(20) },
    { start: pdt(20), end: pdt(22) },
  ]);
  expect(slots[0].start).toBe(pdt(12));
});

test("no overlap returns empty list", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(10), end: pdt(12) }],
    },
    {
      subject: "bob",
      rsvp: "briefed",
      free: [{ start: pdt(18), end: pdt(20) }],
    },
  ]);

  const slots = await asUser(t, userIds.bob).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([]);
});

test("declined participant is ignored", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
    {
      subject: "bob",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
    {
      subject: "carol",
      rsvp: "declined",
      free: [{ start: pdt(0), end: pdt(1) }],
    },
  ]);

  const slots = await asUser(t, userIds.alice).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([
    { start: pdt(14), end: pdt(16) },
    { start: pdt(16), end: pdt(18) },
  ]);
});

test("unauthenticated caller is rejected", async () => {
  const t = convexTest(schema, modules);
  const { plotId } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
  ]);

  await expect(
    t.query(api.solver.slotsForPlot, { plotId }),
  ).rejects.toThrowError("Unauthenticated");
});

test("non-participant is rejected", async () => {
  const t = convexTest(schema, modules);
  const { plotId } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
  ]);
  const eveId = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      authSubject: "eve",
      displayName: "eve",
      impPersona: "test",
      vibeTags: ["anything"],
      shareEventNames: false,
      timeZone: "America/Los_Angeles",
      avatarColor: "hot",
      setupComplete: true,
      createdAt: WINDOW_START,
    });
  });

  await expect(
    asUser(t, eveId).query(api.solver.slotsForPlot, { plotId }),
  ).rejects.toThrowError("Not a participant");
});

test("empty free uses complement of busy inside the plot window", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [],
      busy: [{ start: WINDOW_START, end: pdt(15) }],
    },
    {
      subject: "bob",
      rsvp: "briefed",
      free: [],
      busy: [{ start: WINDOW_START, end: pdt(15) }],
    },
  ]);

  const slots = await asUser(t, userIds.alice).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([
    { start: pdt(15), end: pdt(17) },
    { start: pdt(17), end: pdt(19) },
    { start: pdt(19), end: pdt(21) },
    { start: pdt(21), end: pdt(23) },
  ]);
});

test("invited participant is ignored", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
    {
      subject: "bob",
      rsvp: "invited",
      free: [{ start: pdt(0), end: pdt(1) }],
    },
  ]);

  const slots = await asUser(t, userIds.alice).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([
    { start: pdt(14), end: pdt(16) },
    { start: pdt(16), end: pdt(18) },
  ]);
});

test("missing brief for an eligible user yields no slots", async () => {
  const t = convexTest(schema, modules);
  const { plotId, userIds } = await seedPlot(t, [
    {
      subject: "alice",
      rsvp: "briefed",
      free: [{ start: pdt(14), end: pdt(18) }],
    },
    {
      subject: "bob",
      rsvp: "briefed",
      omitBrief: true,
    },
  ]);

  const slots = await asUser(t, userIds.alice).query(api.solver.slotsForPlot, {
    plotId,
  });

  expect(slots).toEqual([]);
});
