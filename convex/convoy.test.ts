/// <reference types="vite/client" />
import agentTest from "@convex-dev/agent/test";
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function testConvex() {
  const t = convexTest(schema, modules);
  agentTest.register(t);
  return t;
}

/** Saturday 2026-08-22 in America/Los_Angeles (PDT, UTC-7). */
function pdt(hour: number, minute = 0): number {
  return Date.UTC(2026, 7, 22, 7 + hour, minute, 0, 0);
}

const WINDOW_START = pdt(0);
const WINDOW_END = pdt(24);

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
      timeZone: "America/Los_Angeles",
      avatarColor: "lime",
      setupComplete: true,
      createdAt: Date.now(),
    });
  });
}

async function insertBrief(
  t: ReturnType<typeof convexTest>,
  userId: Id<"users">,
  free: Array<{ start: number; end: number }>,
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("briefs", {
      userId,
      windowStart: WINDOW_START,
      windowEnd: WINDOW_END,
      busy: [],
      free,
      constraints: {},
      vibeTags: ["outside"],
      source: "manual",
      updatedAt: Date.now(),
    });
  });
}

async function seedTwoBriefed(
  t: ReturnType<typeof convexTest>,
): Promise<{
  plotId: Id<"plots">;
  alice: Id<"users">;
  bob: Id<"users">;
  legal: { start: number; end: number };
}> {
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("plots", {
      prompt: "saturday outside",
      title: "saturday outside",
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
      rsvp: "briefed",
      createdAt: Date.now(),
    });
    await ctx.db.insert("plotParticipants", {
      plotId: id,
      userId: bob,
      rsvp: "briefed",
      createdAt: Date.now(),
    });
    return id;
  });
  await t.mutation(internal.convoy.ensureThread, { plotId });
  await insertBrief(t, alice, [{ start: pdt(14), end: pdt(18) }]);
  await insertBrief(t, bob, [{ start: pdt(15), end: pdt(19) }]);
  const slots = await asUser(t, alice).query(api.solver.slotsForPlot, {
    plotId,
  });
  expect(slots[0]).toEqual({ start: pdt(15), end: pdt(17) });
  return { plotId, alice, bob, legal: slots[0]! };
}

test("createFromApp stores an agent threadId", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "saturday outside",
  });
  const view = await asUser(t, alice).query(api.plots.get, { plotId });
  expect(typeof view.threadId).toBe("string");
  expect(view.threadId?.length).toBeGreaterThan(0);

  const thread = await asUser(t, alice).query(api.convoy.listThread, {
    plotId,
  });
  expect(thread.threadId).toBe(view.threadId);
  expect(thread.messages).toEqual([]);
});

test("listThread rejects non-participants", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const eve = await insertUser(t, "eve");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "saturday outside",
  });
  await expect(
    asUser(t, eve).query(api.convoy.listThread, { plotId }),
  ).rejects.toThrow("Not a participant");
  await expect(t.query(api.convoy.listThread, { plotId })).rejects.toThrow(
    "Not authenticated",
  );
});

test("proposeSlot rejects a slot not in the solver result", async () => {
  const t = testConvex();
  const { plotId } = await seedTwoBriefed(t);
  await expect(
    t.mutation(internal.convoy.proposeSlot, {
      plotId,
      start: pdt(10),
      end: pdt(12),
    }),
  ).rejects.toThrow("Slot is not in the latest solver result");
});

test("proposeSlot accepts a solver slot", async () => {
  const t = testConvex();
  const { plotId, legal } = await seedTwoBriefed(t);
  const proposed = await t.mutation(internal.convoy.proposeSlot, {
    plotId,
    start: legal.start,
    end: legal.end,
  });
  expect(proposed).toEqual(legal);
  const plot = await t.run(async (ctx) => ctx.db.get(plotId));
  expect(plot?.proposedSlot).toEqual(legal);
});

test("agree throws when the slot is not inside free windows", async () => {
  const t = testConvex();
  const { plotId, alice, bob, legal } = await seedTwoBriefed(t);
  await t.mutation(internal.convoy.proposeSlot, {
    plotId,
    start: legal.start,
    end: legal.end,
  });
  const carol = await insertUser(t, "carol");
  await t.run(async (ctx) => {
    await ctx.db.insert("plotParticipants", {
      plotId,
      userId: carol,
      rsvp: "briefed",
      createdAt: Date.now(),
    });
  });
  await insertBrief(t, carol, [{ start: pdt(8), end: pdt(10) }]);
  await expect(
    t.mutation(internal.convoy.agree, { plotId, userId: carol }),
  ).rejects.toThrow("Slot is not inside free windows");
  await t.mutation(internal.convoy.agree, { plotId, userId: alice });
  await t.mutation(internal.convoy.agree, { plotId, userId: bob });
});

test("lockPlot rejects until every non-declined participant agreed", async () => {
  const t = testConvex();
  const { plotId, alice, bob, legal } = await seedTwoBriefed(t);
  await expect(
    t.mutation(internal.convoy.lockPlot, { plotId }),
  ).rejects.toThrow("No proposed slot");
  await t.mutation(internal.convoy.proposeSlot, {
    plotId,
    start: legal.start,
    end: legal.end,
  });
  await t.mutation(internal.convoy.agree, { plotId, userId: alice });
  await expect(
    t.mutation(internal.convoy.lockPlot, { plotId }),
  ).rejects.toThrow("Not all non-declined participants agreed");
  await t.mutation(internal.convoy.agree, { plotId, userId: bob });
  await t.mutation(internal.convoy.lockPlot, { plotId });
  const plot = await t.run(async (ctx) => ctx.db.get(plotId));
  expect(plot?.status).toBe("locked");
  expect(plot?.lockedSlot).toEqual(legal);
});

test("lockPlot ignores declined participants", async () => {
  const t = testConvex();
  const { plotId, alice, bob, legal } = await seedTwoBriefed(t);
  await t.mutation(internal.convoy.proposeSlot, {
    plotId,
    start: legal.start,
    end: legal.end,
  });
  await t.mutation(internal.convoy.decline, { plotId, userId: bob });
  await t.mutation(internal.convoy.agree, { plotId, userId: alice });
  await t.mutation(internal.convoy.lockPlot, { plotId });
  const plot = await t.run(async (ctx) => ctx.db.get(plotId));
  expect(plot?.status).toBe("locked");
});

test("tick without an LLM key feeds solver slots and does not crash", async () => {
  const t = testConvex();
  const { plotId, alice } = await seedTwoBriefed(t);
  await t.action(internal.convoyTick.tick, { plotId });
  const thread = await asUser(t, alice).query(api.convoy.listThread, {
    plotId,
  });
  expect(thread.threadId).toBeTruthy();
  expect(thread.messages.some((m) => m.text.includes("Solver slots"))).toBe(
    true,
  );
});

test("bindMe schedules a delayed tick", async () => {
  vi.useFakeTimers();
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromMessage, {
    prompt: "saturday outside",
    conversationKey: "conv-tick",
    localParticipantId: "local-alice",
    remoteParticipantIds: ["remote-bob"],
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });
  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-tick",
    imessageParticipantId: "remote-bob",
  });
  await t.finishAllScheduledFunctions(() => {
    vi.runAllTimers();
  });
  const thread = await asUser(t, alice).query(api.convoy.listThread, {
    plotId,
  });
  expect(thread.messages.some((m) => m.text.includes("Solver"))).toBe(true);
  vi.useRealTimers();
});
