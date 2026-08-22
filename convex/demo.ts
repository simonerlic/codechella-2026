import { listMessages, saveMessage } from "@convex-dev/agent";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { createPlotThread } from "./convoy";
import { upsertFriendship } from "./friendships";
import { assignAvatarColor, productUserFields } from "./users";

const DOWN_TTL_MS = 45 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const PLACE_MAX = 80;
const GEOHASH_LEN = 6;
const LIST_THREAD_PAGE = 50;
const DEFAULT_ANCHOR = { lat: 49.2827, lon: -123.1207 };

type VibeTag =
  | "food"
  | "walk"
  | "outside"
  | "inside"
  | "late"
  | "daytime"
  | "cheap"
  | "anything"
  | "small-group"
  | "active";

type CastMember = {
  slug: string;
  displayName: string;
  impPersona: string;
  vibeTags: VibeTag[];
  down: boolean;
  offset: { lat: number; lon: number };
};

const CAST: CastMember[] = [
  {
    slug: "maya",
    displayName: "maya",
    impPersona: "will walk, hates brunch",
    vibeTags: ["walk", "outside", "daytime"],
    down: true,
    offset: { lat: 0.003, lon: -0.004 },
  },
  {
    slug: "nico",
    displayName: "nico",
    impPersona: "late, cheap, food first",
    vibeTags: ["food", "late", "cheap"],
    down: true,
    offset: { lat: -0.004, lon: 0.003 },
  },
  {
    slug: "jules",
    displayName: "jules",
    impPersona: "quiet, small groups, outside",
    vibeTags: ["outside", "anything", "small-group"],
    down: false,
    offset: { lat: 0.002, lon: 0.005 },
  },
];

export const seed = internalMutation({
  args: {
    userId: v.id("users"),
    geohash: v.optional(v.string()),
  },
  returns: v.object({
    lockedPlotId: v.id("plots"),
    plottingPlotId: v.id("plots"),
    friendIds: v.array(v.id("users")),
    downCount: v.number(),
    geohashAnchor: v.string(),
  }),
  handler: async (ctx, args) => {
    const host = await ctx.db.get(args.userId);
    if (host === null) {
      throw new Error("User not found");
    }

    const timeZone =
      host.timeZone.length > 0 ? host.timeZone : "America/Los_Angeles";
    const now = Date.now();
    const window = { start: now, end: now + WEEK_MS };
    const saturday = localSlot(now, timeZone, 6, 16);
    const tonight = localSlot(now, timeZone, -1, 19);

    const anchor = resolveAnchor(args.geohash);
    const friendIds: Id<"users">[] = [];
    let downCount = 0;

    for (const member of CAST) {
      const friendId = await upsertDemoUser(ctx, {
        hostId: args.userId,
        member,
        timeZone,
        now,
      });
      friendIds.push(friendId);
      if (member.down) {
        const hash = encodeGeohash(
          anchor.lat + member.offset.lat,
          anchor.lon + member.offset.lon,
          GEOHASH_LEN,
        );
        await upsertPresence(ctx, friendId, hash, now);
        downCount += 1;
      }
    }

    const lockedPlotId = await upsertPlot(ctx, {
      createdBy: args.userId,
      conversationKey: `demo:${args.userId}:locked`,
      prompt: "saturday, outside, not dinner",
      place: "kits beach",
      status: "locked",
      window,
      proposedSlot: saturday,
      lockedSlot: saturday,
      lockedActivity: "walk",
      createdAt: now - 60_000,
      now,
    });
    const plottingPlotId = await upsertPlot(ctx, {
      createdBy: args.userId,
      conversationKey: `demo:${args.userId}:plotting`,
      prompt: "tonight, cheap, walk",
      place: "main street",
      status: "plotting",
      window,
      proposedSlot: tonight,
      createdAt: now,
      now,
    });

    await bindParticipants(ctx, {
      plotId: lockedPlotId,
      hostId: args.userId,
      friendIds,
      hostRsvp: "agreed",
      friendRsvp: "agreed",
      now,
    });
    await bindParticipants(ctx, {
      plotId: plottingPlotId,
      hostId: args.userId,
      friendIds,
      hostRsvp: "briefed",
      friendRsvp: "agreed",
      now,
    });

    for (const friendId of friendIds) {
      await upsertFriendship(ctx, {
        userA: args.userId,
        userB: friendId,
        viaPlotId: lockedPlotId,
      });
    }

    await writeThreadIfEmpty(ctx, {
      plotId: lockedPlotId,
      createdBy: args.userId,
      title: titleFromPrompt("saturday, outside, not dinner"),
      messages: lockedThread(),
    });
    await writeThreadIfEmpty(ctx, {
      plotId: plottingPlotId,
      createdBy: args.userId,
      title: titleFromPrompt("tonight, cheap, walk"),
      messages: plottingThread(),
    });

    return {
      lockedPlotId,
      plottingPlotId,
      friendIds,
      downCount,
      geohashAnchor: encodeGeohash(anchor.lat, anchor.lon, GEOHASH_LEN),
    };
  },
});

async function upsertDemoUser(
  ctx: MutationCtx,
  args: {
    hostId: Id<"users">;
    member: CastMember;
    timeZone: string;
    now: number;
  },
): Promise<Id<"users">> {
  const authSubject = `demo:${args.hostId}:${args.member.slug}`;
  const existing = await ctx.db
    .query("users")
    .withIndex("by_authSubject", (q) => q.eq("authSubject", authSubject))
    .unique();
  const patch = {
    displayName: args.member.displayName,
    name: args.member.displayName,
    impPersona: args.member.impPersona,
    vibeTags: args.member.vibeTags,
    timeZone: args.timeZone,
    setupComplete: true,
  };
  if (existing !== null) {
    await ctx.db.patch(existing._id, patch);
    return existing._id;
  }
  const base = productUserFields({
    authSubject,
    displayName: args.member.displayName,
    timeZone: args.timeZone,
  });
  return await ctx.db.insert("users", {
    ...base,
    ...patch,
    avatarColor: assignAvatarColor(authSubject),
    createdAt: args.now,
  });
}

async function upsertPresence(
  ctx: MutationCtx,
  userId: Id<"users">,
  geohash: string,
  now: number,
): Promise<void> {
  const existing = await ctx.db
    .query("presence")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  const expiresAt = now + DOWN_TTL_MS;
  if (existing !== null) {
    await ctx.db.patch(existing._id, {
      geohash,
      expiresAt,
      updatedAt: now,
    });
    return;
  }
  await ctx.db.insert("presence", {
    userId,
    geohash,
    expiresAt,
    updatedAt: now,
  });
}

async function upsertPlot(
  ctx: MutationCtx,
  args: {
    createdBy: Id<"users">;
    conversationKey: string;
    prompt: string;
    place: string;
    status: "plotting" | "locked";
    window: { start: number; end: number };
    proposedSlot: { start: number; end: number };
    lockedSlot?: { start: number; end: number };
    lockedActivity?: string;
    createdAt: number;
    now: number;
  },
): Promise<Id<"plots">> {
  const rows = await ctx.db
    .query("plots")
    .withIndex("by_conversationKey", (q) =>
      q.eq("conversationKey", args.conversationKey),
    )
    .take(4);
  const existing = rows.find((row) => row.createdBy === args.createdBy);
  const place = args.place.trim().slice(0, PLACE_MAX);
  const fields = {
    prompt: args.prompt,
    title: titleFromPrompt(args.prompt),
    status: args.status,
    conversationKey: args.conversationKey,
    windowStart: args.window.start,
    windowEnd: args.window.end,
    durationMin: 120,
    proposedSlot: args.proposedSlot,
    place,
    ...(args.lockedSlot !== undefined ? { lockedSlot: args.lockedSlot } : {}),
    ...(args.lockedActivity !== undefined
      ? { lockedActivity: args.lockedActivity }
      : {}),
  };
  if (existing !== undefined) {
    await ctx.db.patch(existing._id, fields);
    return existing._id;
  }
  return await ctx.db.insert("plots", {
    ...fields,
    createdBy: args.createdBy,
    createdAt: args.createdAt,
  });
}

async function bindParticipants(
  ctx: MutationCtx,
  args: {
    plotId: Id<"plots">;
    hostId: Id<"users">;
    friendIds: Id<"users">[];
    hostRsvp: "briefed" | "agreed";
    friendRsvp: "agreed";
    now: number;
  },
): Promise<void> {
  const rows = await ctx.db
    .query("plotParticipants")
    .withIndex("by_plot", (q) => q.eq("plotId", args.plotId))
    .take(16);
  await upsertParticipant(ctx, rows, {
    plotId: args.plotId,
    userId: args.hostId,
    rsvp: args.hostRsvp,
    now: args.now,
  });
  for (const friendId of args.friendIds) {
    await upsertParticipant(ctx, rows, {
      plotId: args.plotId,
      userId: friendId,
      rsvp: args.friendRsvp,
      now: args.now,
    });
  }
}

async function upsertParticipant(
  ctx: MutationCtx,
  existing: Array<{ _id: Id<"plotParticipants">; userId?: Id<"users"> }>,
  args: {
    plotId: Id<"plots">;
    userId: Id<"users">;
    rsvp: "briefed" | "agreed";
    now: number;
  },
): Promise<void> {
  const row = existing.find((item) => item.userId === args.userId);
  if (row !== undefined) {
    await ctx.db.patch(row._id, { rsvp: args.rsvp });
    return;
  }
  await ctx.db.insert("plotParticipants", {
    plotId: args.plotId,
    userId: args.userId,
    rsvp: args.rsvp,
    createdAt: args.now,
  });
}

async function writeThreadIfEmpty(
  ctx: MutationCtx,
  args: {
    plotId: Id<"plots">;
    createdBy: Id<"users">;
    title: string;
    messages: Array<{
      role: "system" | "assistant";
      agentName: string;
      content: string;
    }>;
  },
): Promise<void> {
  const threadId = await createPlotThread(ctx, {
    plotId: args.plotId,
    createdBy: args.createdBy,
    title: args.title,
  });
  const page = await listMessages(ctx, components.agent, {
    threadId,
    paginationOpts: { cursor: null, numItems: LIST_THREAD_PAGE },
    excludeToolMessages: true,
  });
  if (page.page.length > 0) {
    return;
  }
  for (const message of args.messages) {
    await saveMessage(ctx, components.agent, {
      threadId,
      message: { role: message.role, content: message.content },
      agentName: message.agentName,
    });
  }
}

function lockedThread(): Array<{
  role: "system" | "assistant";
  agentName: string;
  content: string;
}> {
  return [
    {
      role: "assistant",
      agentName: "your imp",
      content: "checking briefs for saturday outside.",
    },
    {
      role: "system",
      agentName: "solver",
      content: "solver: sat 16:00–18:00",
    },
    {
      role: "assistant",
      agentName: "maya's imp",
      content: "that slot is inside the brief. kits beach, a walk.",
    },
    {
      role: "assistant",
      agentName: "nico's imp",
      content: "not dinner. walk works.",
    },
    {
      role: "assistant",
      agentName: "your imp",
      content: "agreed (inside your brief).",
    },
    {
      role: "assistant",
      agentName: "jules's imp",
      content: "agreed (inside your brief).",
    },
    {
      role: "assistant",
      agentName: "your imp",
      content: "locked. sat 4p, kits beach.",
    },
  ];
}

function plottingThread(): Array<{
  role: "system" | "assistant";
  agentName: string;
  content: string;
}> {
  return [
    {
      role: "assistant",
      agentName: "your imp",
      content: "maya and nico are briefed. looking at tonight.",
    },
    {
      role: "system",
      agentName: "solver",
      content: "solver: today 19:00–21:00",
    },
    {
      role: "assistant",
      agentName: "maya's imp",
      content: "walk, cheap. that slot is inside the brief.",
    },
    {
      role: "assistant",
      agentName: "nico's imp",
      content: "agreed (inside your brief).",
    },
  ];
}

function titleFromPrompt(prompt: string): string {
  return prompt;
}

function resolveAnchor(geohash: string | undefined): {
  lat: number;
  lon: number;
} {
  if (geohash === undefined) {
    return DEFAULT_ANCHOR;
  }
  const trimmed = geohash.trim();
  if (trimmed.length === 0) {
    return DEFAULT_ANCHOR;
  }
  const decoded = decodeGeohashCenter(trimmed);
  if (decoded === null) {
    throw new Error("geohash required");
  }
  return decoded;
}

/** weekday: 0–6 Sun–Sat, or -1 for the next occurrence of `hour` today/tomorrow. */
function localSlot(
  now: number,
  timeZone: string,
  weekday: number,
  hour: number,
): { start: number; end: number } {
  const local = localParts(now, timeZone);
  let daysAhead: number;
  if (weekday < 0) {
    daysAhead = local.hour >= hour ? 1 : 0;
  } else {
    daysAhead = (weekday - local.weekday + 7) % 7;
    if (daysAhead === 0 && local.hour >= hour) {
      daysAhead = 7;
    }
  }
  const date = addUtcDays(local.year, local.month, local.day, daysAhead);
  const start = zonedLocalToUtcMs(
    date.year,
    date.month,
    date.day,
    hour,
    0,
    timeZone,
  );
  return { start, end: start + 2 * 60 * 60 * 1000 };
}

function localParts(ms: number, timeZone: string) {
  const map: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms))) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    weekday: Math.max(0, weekdays.indexOf(map.weekday ?? "Sun")),
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
  };
}

function addUtcDays(
  year: number,
  month: number,
  day: number,
  days: number,
): { year: number; month: number; day: number } {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function zonedLocalToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(utcGuess))) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  const asIfUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second),
  );
  return utcGuess - (asIfUtc - utcGuess);
}

const GEOHASH_ALPHABET = "0123456789bcdefghjkmnpqrstuvwxyz";

function encodeGeohash(latitude: number, longitude: number, length: number) {
  let minLat = -90;
  let maxLat = 90;
  let minLon = -180;
  let maxLon = 180;
  let even = true;
  let bit = 0;
  let ch = 0;
  let hash = "";
  while (hash.length < length) {
    if (even) {
      const mid = (minLon + maxLon) / 2;
      if (longitude >= mid) {
        ch |= 1 << (4 - bit);
        minLon = mid;
      } else {
        maxLon = mid;
      }
    } else {
      const mid = (minLat + maxLat) / 2;
      if (latitude >= mid) {
        ch |= 1 << (4 - bit);
        minLat = mid;
      } else {
        maxLat = mid;
      }
    }
    even = !even;
    if (bit < 4) {
      bit += 1;
    } else {
      hash += GEOHASH_ALPHABET[ch];
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

function decodeGeohashCenter(
  hash: string,
): { lat: number; lon: number } | null {
  if (hash.length === 0) {
    return null;
  }
  let minLat = -90;
  let maxLat = 90;
  let minLon = -180;
  let maxLon = 180;
  let even = true;
  for (const character of hash.toLowerCase()) {
    const value = GEOHASH_ALPHABET.indexOf(character);
    if (value < 0) {
      return null;
    }
    for (const mask of [16, 8, 4, 2, 1]) {
      if (even) {
        const mid = (minLon + maxLon) / 2;
        if ((value & mask) !== 0) {
          minLon = mid;
        } else {
          maxLon = mid;
        }
      } else {
        const mid = (minLat + maxLat) / 2;
        if ((value & mask) !== 0) {
          minLat = mid;
        } else {
          maxLat = mid;
        }
      }
      even = !even;
    }
  }
  return { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 };
}
