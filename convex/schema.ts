import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const vibeTag = v.union(
  v.literal("food"),
  v.literal("walk"),
  v.literal("outside"),
  v.literal("inside"),
  v.literal("late"),
  v.literal("daytime"),
  v.literal("cheap"),
  v.literal("anything"),
  v.literal("small-group"),
  v.literal("active"),
);

export const avatarColor = v.union(
  v.literal("lime"),
  v.literal("hot"),
  v.literal("blue"),
);

const interval = v.object({
  start: v.number(),
  end: v.number(),
});

export const standingBlock = v.object({
  days: v.array(v.number()),
  startMin: v.number(),
  endMin: v.number(),
});

export default defineSchema({
  ...authTables,
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    authSubject: v.string(),
    displayName: v.string(),
    impPersona: v.string(),
    vibeTags: v.array(vibeTag),
    shareEventNames: v.boolean(),
    timeZone: v.string(),
    avatarColor,
    setupComplete: v.boolean(),
    standingBusy: v.optional(v.array(standingBlock)),
    createdAt: v.number(),
  })
    .index("email", ["email"])
    .index("phone", ["phone"])
    .index("by_authSubject", ["authSubject"]),

  briefs: defineTable({
    userId: v.id("users"),
    windowStart: v.number(),
    windowEnd: v.number(),
    busy: v.array(interval),
    free: v.array(interval),
    constraints: v.object({
      noMornings: v.optional(v.boolean()),
      notes: v.optional(v.string()),
    }),
    vibeTags: v.array(vibeTag),
    source: v.union(v.literal("deviceImp"), v.literal("manual")),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  plots: defineTable({
    prompt: v.string(),
    title: v.optional(v.string()),
    status: v.union(
      v.literal("plotting"),
      v.literal("locked"),
      v.literal("cancelled"),
    ),
    createdBy: v.id("users"),
    conversationKey: v.optional(v.string()),
    windowStart: v.number(),
    windowEnd: v.number(),
    durationMin: v.number(),
    proposedSlot: v.optional(interval),
    lockedSlot: v.optional(interval),
    lockedActivity: v.optional(v.string()),
    place: v.optional(v.string()),
    threadId: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_creator", ["createdBy"])
    .index("by_conversationKey", ["conversationKey"])
    .index("by_status", ["status"]),

  plotParticipants: defineTable({
    plotId: v.id("plots"),
    userId: v.optional(v.id("users")),
    conversationKey: v.optional(v.string()),
    imessageParticipantId: v.optional(v.string()),
    rsvp: v.union(
      v.literal("invited"),
      v.literal("briefed"),
      v.literal("agreed"),
      v.literal("declined"),
    ),
    dismissedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_plot", ["plotId"])
    .index("by_user", ["userId"])
    .index("by_imessage", ["conversationKey", "imessageParticipantId"]),

  friendships: defineTable({
    userA: v.id("users"),
    userB: v.id("users"),
    viaPlotId: v.id("plots"),
    createdAt: v.number(),
  })
    .index("by_userA", ["userA"])
    .index("by_userB", ["userB"])
    .index("by_pair", ["userA", "userB"]),

  presence: defineTable({
    userId: v.id("users"),
    geohash: v.string(),
    expiresAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_expiry", ["expiresAt"]),
});
