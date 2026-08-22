import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";

const MAX_FRIENDSHIPS_PER_SIDE = 200;
const MAX_PARTICIPANTS = 64;

export async function upsertFriendship(
  ctx: MutationCtx,
  args: {
    userA: Id<"users">;
    userB: Id<"users">;
    viaPlotId: Id<"plots">;
  },
): Promise<void> {
  if (args.userA === args.userB) {
    return;
  }
  const userA = args.userA < args.userB ? args.userA : args.userB;
  const userB = args.userA < args.userB ? args.userB : args.userA;
  const existing = await ctx.db
    .query("friendships")
    .withIndex("by_pair", (q) => q.eq("userA", userA).eq("userB", userB))
    .first();
  if (existing !== null) {
    return;
  }
  await ctx.db.insert("friendships", {
    userA,
    userB,
    viaPlotId: args.viaPlotId,
    createdAt: Date.now(),
  });
}

export async function upsertFriendshipsWithBound(
  ctx: MutationCtx,
  args: { plotId: Id<"plots">; userId: Id<"users"> },
): Promise<void> {
  const participants = await ctx.db
    .query("plotParticipants")
    .withIndex("by_plot", (q) => q.eq("plotId", args.plotId))
    .take(MAX_PARTICIPANTS);
  for (const row of participants) {
    if (row.userId === undefined || row.userId === args.userId) {
      continue;
    }
    await upsertFriendship(ctx, {
      userA: args.userId,
      userB: row.userId,
      viaPlotId: args.plotId,
    });
  }
}

export const upsert = internalMutation({
  args: {
    userA: v.id("users"),
    userB: v.id("users"),
    viaPlotId: v.id("plots"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await upsertFriendship(ctx, args);
    return null;
  },
});

export const listMine = query({
  args: {},
  returns: v.array(
    v.object({
      userId: v.id("users"),
      displayName: v.string(),
      viaPlotId: v.id("plots"),
    }),
  ),
  handler: async (ctx) => {
    const callerId = await requireCallerUserId(ctx);
    const asA = await ctx.db
      .query("friendships")
      .withIndex("by_userA", (q) => q.eq("userA", callerId))
      .take(MAX_FRIENDSHIPS_PER_SIDE);
    const asB = await ctx.db
      .query("friendships")
      .withIndex("by_userB", (q) => q.eq("userB", callerId))
      .take(MAX_FRIENDSHIPS_PER_SIDE);

    const out: Array<{
      userId: Id<"users">;
      displayName: string;
      viaPlotId: Id<"plots">;
    }> = [];
    const seen = new Set<string>();
    for (const row of [...asA, ...asB]) {
      const otherId = row.userA === callerId ? row.userB : row.userA;
      if (seen.has(otherId)) {
        continue;
      }
      seen.add(otherId);
      const other = await ctx.db.get(otherId);
      out.push({
        userId: otherId,
        displayName: other?.displayName ?? "friend",
        viaPlotId: row.viaPlotId,
      });
    }
    return out;
  },
});

async function requireCallerUserId(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Not authenticated");
  }
  const user = await ctx.db.get(userId);
  if (user === null) {
    throw new Error("Not authenticated");
  }
  return userId;
}
