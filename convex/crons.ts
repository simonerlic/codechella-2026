import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "purge expired presence",
  { minutes: 5 },
  internal.presence.purgeExpiredPresence,
);

export default crons;
