/// <reference types="vite/client" />
import agentTest from "@convex-dev/agent/test";
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function testConvex() {
  const t = convexTest(schema, modules);
  agentTest.register(t);
  return t;
}

const WINDOW_START = 1_700_000_000_000;
const WINDOW_END = WINDOW_START + 7 * 24 * 60 * 60 * 1000;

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

async function createMessagePlot(
  t: ReturnType<typeof convexTest>,
  creator: Id<"users">,
  remotes: string[] = ["remote-bob", "remote-carol"],
) {
  return await asUser(t, creator).mutation(api.plots.createFromMessage, {
    prompt: "saturday, outside",
    conversationKey: "conv-1",
    localParticipantId: "local-alice",
    remoteParticipantIds: remotes,
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });
}

test("unauthenticated bindMe fails", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const plotId = await createMessagePlot(t, alice, ["remote-bob"]);
  await expect(
    t.mutation(api.plotParticipants.bindMe, {
      plotId,
      conversationKey: "conv-1",
      imessageParticipantId: "remote-bob",
    }),
  ).rejects.toThrow("Not authenticated");
});

test("bindMe binds opaque iMessage id and upserts friendships", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const carol = await insertUser(t, "carol");
  const plotId = await createMessagePlot(t, alice);

  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });

  const view = await asUser(t, bob).query(api.plots.get, { plotId });
  expect(view.counts.invited).toBe(3);

  const bobFriends = await asUser(t, bob).query(api.friendships.listMine, {});
  expect(bobFriends).toHaveLength(1);
  expect(bobFriends[0]?.userId).toBe(alice);
  expect(bobFriends[0]?.displayName).toBe("alice");
  expect(bobFriends[0]?.viaPlotId).toBe(plotId);

  const aliceFriends = await asUser(t, alice).query(
    api.friendships.listMine,
    {},
  );
  expect(aliceFriends.map((f) => f.userId).sort()).toEqual([bob].sort());

  await asUser(t, carol).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-carol",
  });

  const carolFriends = await asUser(t, carol).query(
    api.friendships.listMine,
    {},
  );
  expect(carolFriends.map((f) => f.userId).sort()).toEqual([alice, bob].sort());

  const pair = await t.run(async (ctx) => {
    const userA = alice < bob ? alice : bob;
    const userB = alice < bob ? bob : alice;
    return await ctx.db
      .query("friendships")
      .withIndex("by_pair", (q) => q.eq("userA", userA).eq("userB", userB))
      .unique();
  });
  expect(pair).not.toBeNull();
  expect(pair!.userA < pair!.userB).toBe(true);

  const bobMine = await asUser(t, bob).query(api.plots.listMine, {});
  expect(bobMine.map((p) => p._id)).toEqual([plotId]);
});

test("bindMe is idempotent for the same user", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await createMessagePlot(t, alice, ["remote-bob"]);

  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });
  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });

  const rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
  });
  const bound = rows.filter((r) => r.userId === bob);
  expect(bound).toHaveLength(1);

  const friends = await asUser(t, bob).query(api.friendships.listMine, {});
  expect(friends).toHaveLength(1);
});

test("bindMe fails if another user already bound the triple", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const carol = await insertUser(t, "carol");
  const plotId = await createMessagePlot(t, alice, ["remote-bob"]);

  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });
  await expect(
    asUser(t, carol).mutation(api.plotParticipants.bindMe, {
      plotId,
      conversationKey: "conv-1",
      imessageParticipantId: "remote-bob",
    }),
  ).rejects.toThrow("Already bound to another user");
});

test("bindMe fails on wrong triple or already-bound caller", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await createMessagePlot(t, alice, ["remote-bob", "remote-carol"]);

  await expect(
    asUser(t, bob).mutation(api.plotParticipants.bindMe, {
      plotId,
      conversationKey: "conv-other",
      imessageParticipantId: "remote-bob",
    }),
  ).rejects.toThrow("Participant not found");
  await expect(
    asUser(t, bob).mutation(api.plotParticipants.bindMe, {
      plotId,
      conversationKey: "conv-1",
      imessageParticipantId: "no-such-person",
    }),
  ).rejects.toThrow("Participant not found");

  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });
  await expect(
    asUser(t, bob).mutation(api.plotParticipants.bindMe, {
      plotId,
      conversationKey: "conv-1",
      imessageParticipantId: "remote-carol",
    }),
  ).rejects.toThrow("Already a participant");
});

test("friendships upsert is a no-op for an existing pair", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const first = await createMessagePlot(t, alice, ["remote-bob"]);
  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId: first,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });

  const second = await asUser(t, alice).mutation(api.plots.createFromMessage, {
    prompt: "another plot",
    conversationKey: "conv-2",
    localParticipantId: "local-alice",
    remoteParticipantIds: ["remote-bob"],
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });
  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId: second,
    conversationKey: "conv-2",
    imessageParticipantId: "remote-bob",
  });

  const aliceFriends = await asUser(t, alice).query(
    api.friendships.listMine,
    {},
  );
  expect(aliceFriends).toHaveLength(1);
  expect(aliceFriends[0]?.viaPlotId).toBe(first);
});

test("listForPlot is participants only; unbound squares have no user", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const eve = await insertUser(t, "eve");
  const plotId = await createMessagePlot(t, alice);

  await expect(t.query(api.plotParticipants.listForPlot, { plotId })).rejects.toThrow(
    "Not authenticated",
  );
  await expect(
    asUser(t, eve).query(api.plotParticipants.listForPlot, { plotId }),
  ).rejects.toThrow("Not a participant");

  const beforeBind = await asUser(t, alice).query(
    api.plotParticipants.listForPlot,
    { plotId },
  );
  expect(beforeBind).toHaveLength(3);
  expect(beforeBind.filter((p) => p.userId === alice)).toHaveLength(1);
  expect(beforeBind.filter((p) => p.userId === undefined)).toHaveLength(2);
  expect(beforeBind.find((p) => p.userId === alice)?.displayName).toBe("alice");

  await asUser(t, bob).mutation(api.plotParticipants.bindMe, {
    plotId,
    conversationKey: "conv-1",
    imessageParticipantId: "remote-bob",
  });
  const afterBind = await asUser(t, bob).query(
    api.plotParticipants.listForPlot,
    { plotId },
  );
  expect(afterBind.map((p) => p.userId).filter(Boolean).sort()).toEqual(
    [alice, bob].sort(),
  );
  expect(afterBind.filter((p) => p.userId === undefined)).toHaveLength(1);
});

test("setRsvp agree/decline is caller-only and only while plotting", async () => {
  const t = testConvex();
  const alice = await insertUser(t, "alice");
  const bob = await insertUser(t, "bob");
  const plotId = await asUser(t, alice).mutation(api.plots.createFromApp, {
    prompt: "saturday, outside",
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
  });

  await expect(
    t.mutation(api.plotParticipants.setRsvp, { plotId, rsvp: "declined" }),
  ).rejects.toThrow("Not authenticated");
  await expect(
    asUser(t, bob).mutation(api.plotParticipants.setRsvp, {
      plotId,
      rsvp: "declined",
    }),
  ).rejects.toThrow("Not a participant");
  await expect(
    asUser(t, alice).mutation(api.plotParticipants.setRsvp, {
      plotId,
      rsvp: "agreed",
    }),
  ).rejects.toThrow("No proposed slot");

  await asUser(t, alice).mutation(api.plotParticipants.setRsvp, {
    plotId,
    rsvp: "declined",
  });
  let rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
  });
  expect(rows[0]?.rsvp).toBe("declined");

  await t.run(async (ctx) => {
    await ctx.db.patch(plotId, {
      proposedSlot: {
        start: WINDOW_START + 60 * 60 * 1000,
        end: WINDOW_START + 3 * 60 * 60 * 1000,
      },
    });
  });
  await asUser(t, alice).mutation(api.plotParticipants.setRsvp, {
    plotId,
    rsvp: "agreed",
  });
  rows = await t.run(async (ctx) => {
    return await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(8);
  });
  expect(rows[0]?.rsvp).toBe("agreed");

  await asUser(t, alice).mutation(api.plots.cancel, { plotId });
  await expect(
    asUser(t, alice).mutation(api.plotParticipants.setRsvp, {
      plotId,
      rsvp: "declined",
    }),
  ).rejects.toThrow("Plot is not plotting");
});
