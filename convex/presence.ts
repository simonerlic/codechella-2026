import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";

const DOWN_TTL_MS = 45 * 60 * 1000;
const MAX_FRIENDSHIPS_PER_SIDE = 200;
const PURGE_PAGE_SIZE = 100;

const downFriendValidator = v.object({
  userId: v.id("users"),
  displayName: v.string(),
  geohash: v.string(),
  expiresAt: v.number(),
  updatedAt: v.number(),
});

export const setDown = mutation({
  args: { geohash: v.string() },
  returns: v.object({ expiresAt: v.number() }),
  handler: async (ctx, { geohash }) => {
    const userId = await requireCallerUserId(ctx);
    const trimmed = geohash.trim();
    if (trimmed.length === 0) {
      throw new Error("geohash required");
    }

    const now = Date.now();
    const expiresAt = now + DOWN_TTL_MS;
    const existing = await presenceForUser(ctx, userId);
    if (existing !== null) {
      await ctx.db.patch(existing._id, {
        geohash: trimmed,
        expiresAt,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("presence", {
        userId,
        geohash: trimmed,
        expiresAt,
        updatedAt: now,
      });
    }
    return { expiresAt };
  },
});

export const setUp = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await requireCallerUserId(ctx);
    const existing = await presenceForUser(ctx, userId);
    if (existing !== null) {
      await ctx.db.delete(existing._id);
    }
    return null;
  },
});

export const listDownFriends = query({
  args: {},
  returns: v.array(downFriendValidator),
  handler: async (ctx) => {
    const callerId = await requireCallerUserId(ctx);
    const now = Date.now();
    const friendIds = await friendIdsFor(ctx, callerId);
    const out: Array<{
      userId: Id<"users">;
      displayName: string;
      geohash: string;
      expiresAt: number;
      updatedAt: number;
    }> = [];

    for (const friendId of friendIds) {
      const presence = await presenceForUser(ctx, friendId);
      if (presence === null || presence.expiresAt < now) {
        continue;
      }
      const user = await ctx.db.get(friendId);
      if (user === null) {
        continue;
      }
      out.push({
        userId: friendId,
        displayName: user.displayName.length > 0 ? user.displayName : "friend",
        geohash: presence.geohash,
        expiresAt: presence.expiresAt,
        updatedAt: presence.updatedAt,
      });
    }
    return out;
  },
});

export const purgeExpiredPresence = internalMutation({
  args: {},
  returns: v.object({ deleted: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query("presence")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now))
      .take(PURGE_PAGE_SIZE);
    for (const row of expired) {
      await ctx.db.delete(row._id);
    }
    return { deleted: expired.length };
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

async function presenceForUser(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("presence")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

async function friendIdsFor(
  ctx: QueryCtx,
  callerId: Id<"users">,
): Promise<Id<"users">[]> {
  const asA = await ctx.db
    .query("friendships")
    .withIndex("by_userA", (q) => q.eq("userA", callerId))
    .take(MAX_FRIENDSHIPS_PER_SIDE);
  const asB = await ctx.db
    .query("friendships")
    .withIndex("by_userB", (q) => q.eq("userB", callerId))
    .take(MAX_FRIENDSHIPS_PER_SIDE);

  const ids = new Set<Id<"users">>();
  for (const row of asA) {
    ids.add(row.userB);
  }
  for (const row of asB) {
    ids.add(row.userA);
  }
  ids.delete(callerId);
  return [...ids];
}
