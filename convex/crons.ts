import { cronJobs, makeFunctionReference } from "convex/server";

const crons = cronJobs();
const refreshMonthlyMatchaRef = makeFunctionReference<"action", Record<string, never>, null>(
  "comparisonActions:refreshMonthlyMatcha",
);

crons.monthly(
  "refresh monthly matcha observations",
  { day: 1, hourUTC: 1, minuteUTC: 0 },
  refreshMonthlyMatchaRef,
  {},
);

export default crons;
