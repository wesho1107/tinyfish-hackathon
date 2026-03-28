"use node";

import { actionGeneric, makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

import { buildComparisonResult, buildSummary } from "../core/comparison";
import {
  answerGroundedQuestion,
  fetchFlightQuote,
  fetchProductObservations,
  generateSessionSummary,
} from "../core/integrations";
import { getMarketBySlug, MARKETS } from "../core/markets";
import type {
  ChatMessage,
  ComparisonResult,
  ComparisonSession,
  FlightQuote,
  ProductObservation,
} from "../core/contracts";

const sessionQueryRef = makeFunctionReference<
  "query",
  { sessionId: string },
  ComparisonSession | null
>("comparison:getComparisonSession");

const createSessionRef = makeFunctionReference<
  "mutation",
  {
    sessionId: string;
    originSlug: string;
    destinationSlugs: string[];
    quantity: number;
    travelMonth: string;
    productCategory: string;
  },
  null
>("comparison:createComparisonSession");

const updateSessionRef = makeFunctionReference<
  "mutation",
  {
    sessionId: string;
    status?: string;
    productStatus?: string;
    flightStatus?: string;
    summary?: string;
    notices?: string[];
  },
  null
>("comparison:updateSessionState");

const replaceResultsRef = makeFunctionReference<
  "mutation",
  { sessionId: string; results: ComparisonResult[] },
  null
>("comparison:replaceComparisonResults");

const getValidProductRef = makeFunctionReference<
  "query",
  { marketSlug: string; productCategory: string },
  ProductObservation[]
>("comparison:getValidProductObservations");

const getValidFlightRef = makeFunctionReference<
  "query",
  { originSlug: string; destinationSlug: string; travelMonth: string },
  FlightQuote | null
>("comparison:getValidFlightQuote");

const replaceProductRef = makeFunctionReference<
  "mutation",
  { marketSlug: string; productCategory: string; observations: ProductObservation[] },
  ProductObservation[]
>("comparison:replaceProductObservations");

const replaceFlightRef = makeFunctionReference<
  "mutation",
  { quote: FlightQuote },
  FlightQuote
>("comparison:replaceFlightQuote");

const appendMessageRef = makeFunctionReference<
  "mutation",
  { sessionId: string; message: ChatMessage },
  null
>("comparison:appendChatMessage");

type ActionRunner = {
  runQuery: <TReturn>(
    reference: ReturnType<typeof makeFunctionReference<"query">>,
    args: unknown,
  ) => Promise<TReturn>;
  runAction: <TReturn>(
    reference: ReturnType<typeof makeFunctionReference<"action">>,
    args: unknown,
  ) => Promise<TReturn>;
};

const scrapeProductRef = makeFunctionReference<
  "action",
  { marketSlug: string; productCategory: string },
  ProductObservation[]
>("comparisonActions:scrapeProduct");

const refreshFlightRef = makeFunctionReference<
  "action",
  { originSlug: string; destinationSlug: string; travelMonth: string },
  FlightQuote | null
>("comparisonActions:refreshFlightQuote");

async function getOrCreateProductObservations(
  ctx: ActionRunner,
  marketSlug: string,
  productCategory: string,
) {
  const cached = (await ctx.runQuery(getValidProductRef, {
    marketSlug,
    productCategory,
  })) as ProductObservation[];
  if (cached.length > 0) {
    return cached;
  }

  return (await ctx.runAction(scrapeProductRef, {
    marketSlug,
    productCategory,
  })) as ProductObservation[];
}

async function getOrCreateFlightQuote(
  ctx: ActionRunner,
  originSlug: string,
  destinationSlug: string,
  travelMonth: string,
) {
  const cached = (await ctx.runQuery(getValidFlightRef, {
    originSlug,
    destinationSlug,
    travelMonth,
  })) as FlightQuote | null;
  if (cached) {
    return cached;
  }

  return (await ctx.runAction(refreshFlightRef, {
    originSlug,
    destinationSlug,
    travelMonth,
  })) as FlightQuote | null;
}

function formatFailureReason(reason: unknown) {
  if (reason instanceof Error) {
    return reason.message;
  }

  return typeof reason === "string" ? reason : "Unknown provider failure.";
}

export const scrapeProduct = actionGeneric({
  args: {
    marketSlug: v.string(),
    productCategory: v.string(),
  },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const market = getMarketBySlug(args.marketSlug);
    if (!market) {
      return [];
    }

    const observations = await fetchProductObservations({ market });
    await ctx.runMutation(replaceProductRef, {
      marketSlug: args.marketSlug,
      productCategory: args.productCategory,
      observations,
    });
    return observations;
  },
});

export const refreshFlightQuote = actionGeneric({
  args: {
    originSlug: v.string(),
    destinationSlug: v.string(),
    travelMonth: v.string(),
  },
  returns: v.union(v.any(), v.null()),
  handler: async (ctx, args) => {
    const origin = getMarketBySlug(args.originSlug);
    const destination = getMarketBySlug(args.destinationSlug);
    if (!origin || !destination) {
      return null;
    }

    const quote = await fetchFlightQuote({
      origin,
      destination,
      travelMonth: args.travelMonth,
    });
    await ctx.runMutation(replaceFlightRef, { quote });
    return quote;
  },
});

export const beginComparison = actionGeneric({
  args: {
    originSlug: v.string(),
    destinationSlugs: v.array(v.string()),
    quantity: v.number(),
    travelMonth: v.string(),
    productCategory: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const sessionId = crypto.randomUUID();
    await ctx.runMutation(createSessionRef, {
      sessionId,
      originSlug: args.originSlug,
      destinationSlugs: args.destinationSlugs,
      quantity: args.quantity,
      travelMonth: args.travelMonth,
      productCategory: args.productCategory,
    });

    await ctx.scheduler.runAfter(0, internal.comparisonActions.processComparison, {
      sessionId,
      originSlug: args.originSlug,
      destinationSlugs: args.destinationSlugs,
      quantity: args.quantity,
      travelMonth: args.travelMonth,
      productCategory: args.productCategory,
    });

    return ctx.runQuery(sessionQueryRef, { sessionId });
  },
});

export const processComparison = internalAction({
  args: {
    sessionId: v.string(),
    originSlug: v.string(),
    destinationSlugs: v.array(v.string()),
    quantity: v.number(),
    travelMonth: v.string(),
    productCategory: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      await ctx.runMutation(updateSessionRef, {
        sessionId: args.sessionId,
        status: "loading",
        productStatus: "loading",
        flightStatus: "loading",
        summary: "Searching for matcha store URLs and checking product freshness...",
      });

      const productMarketSlugs = [args.originSlug, ...args.destinationSlugs];
      const productSettled = await Promise.allSettled(
        productMarketSlugs.map(async (marketSlug) => [
          marketSlug,
          await getOrCreateProductObservations(ctx, marketSlug, args.productCategory),
        ]),
      );
      const productFailures = productSettled.flatMap((result, index) =>
        result.status === "rejected"
          ? [
              `${productMarketSlugs[index]}: ${formatFailureReason(result.reason)}`,
            ]
          : [],
      );
      if (productFailures.length > 0) {
        throw new Error(
          `Matcha scraping failed for ${productFailures.join("; ")}`,
        );
      }
      const productEntries = productSettled
        .filter(
          (
            result,
          ): result is PromiseFulfilledResult<[string, ProductObservation[]]> =>
            result.status === "fulfilled",
        )
        .map((result) => result.value);

      await ctx.runMutation(updateSessionRef, {
        sessionId: args.sessionId,
        status: "partial",
        productStatus: "ready",
        summary:
          "Store URLs resolved and matcha scraping finished. Checking cached and live return fares...",
      });

      const flightSettled = await Promise.allSettled(
        args.destinationSlugs.map(async (destinationSlug) => [
          destinationSlug,
          await getOrCreateFlightQuote(
            ctx,
            args.originSlug,
            destinationSlug,
            args.travelMonth,
          ),
        ]),
      );
      const flightFailures = flightSettled.flatMap((result, index) =>
        result.status === "rejected"
          ? [
              `${args.destinationSlugs[index]}: ${formatFailureReason(result.reason)}`,
            ]
          : [],
      );
      if (flightFailures.length > 0) {
        throw new Error(
          `Flight scraping failed for ${flightFailures.join("; ")}`,
        );
      }
      const flightEntries = flightSettled
        .filter(
          (
            result,
          ): result is PromiseFulfilledResult<[string, FlightQuote | null]> =>
            result.status === "fulfilled",
        )
        .map((result) => result.value);

      await ctx.runMutation(updateSessionRef, {
        sessionId: args.sessionId,
        status: "partial",
        flightStatus: "ready",
        summary: "Flights ready. Computing normalized break-even thresholds...",
      });

      const origin = getMarketBySlug(args.originSlug);
      if (!origin) {
        throw new Error(`Unknown origin market: ${args.originSlug}`);
      }

      const productObservationsByMarket = Object.fromEntries(productEntries) as Record<
        string,
        ProductObservation[]
      >;
      const flightQuotesByDestination = Object.fromEntries(flightEntries) as Record<
        string,
        FlightQuote | null
      >;

      const results = args.destinationSlugs
        .map((destinationSlug) => {
          const destination = getMarketBySlug(destinationSlug);
          if (!destination) {
            return null;
          }

          return buildComparisonResult({
            destination,
            quantity: args.quantity,
            originObservations: productObservationsByMarket[args.originSlug] ?? [],
            destinationObservations:
              productObservationsByMarket[destinationSlug] ?? [],
            bestFlightQuote: flightQuotesByDestination[destinationSlug] ?? null,
          });
        })
        .filter((result): result is ComparisonResult => Boolean(result));

      const summary = buildSummary({
        quantity: args.quantity,
        origin,
        results,
      });

      await ctx.runMutation(replaceResultsRef, {
        sessionId: args.sessionId,
        results,
      });
      await ctx.runMutation(updateSessionRef, {
        sessionId: args.sessionId,
        status: "ready",
        summary,
        notices: [
          "Matcha observations are refreshed monthly and reused when still valid.",
          "Flight quotes are fetched only on demand and expire after 12 hours.",
        ],
      });

      const session = await ctx.runQuery(sessionQueryRef, {
        sessionId: args.sessionId,
      });
      if (!session) {
        throw new Error("Comparison session disappeared before completion.");
      }

      const enrichedSummary = await generateSessionSummary(session);
      await ctx.runMutation(updateSessionRef, {
        sessionId: args.sessionId,
        summary: enrichedSummary,
      });
    } catch (error) {
      await ctx.runMutation(updateSessionRef, {
        sessionId: args.sessionId,
        status: "error",
        summary:
          error instanceof Error
            ? error.message
            : "Comparison failed while scraping live data.",
        notices: [
          "The workflow did not complete successfully. Check Convex logs for the failing provider call.",
        ],
      });
    }

    return null;
  },
});

export const sendChatMessage = actionGeneric({
  args: {
    sessionId: v.string(),
    message: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const session = await ctx.runQuery(sessionQueryRef, {
      sessionId: args.sessionId,
    });
    if (!session) {
      throw new Error("Session not found.");
    }

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: args.message,
      createdAt: new Date().toISOString(),
    };
    await ctx.runMutation(appendMessageRef, {
      sessionId: args.sessionId,
      message: userMessage,
    });

    const refreshedSession = await ctx.runQuery(sessionQueryRef, {
      sessionId: args.sessionId,
    });
    if (!refreshedSession) {
      throw new Error("Session not found after user message.");
    }

    const assistantContent = await answerGroundedQuestion(
      refreshedSession,
      args.message,
    );
    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: assistantContent,
      createdAt: new Date().toISOString(),
    };

    await ctx.runMutation(appendMessageRef, {
      sessionId: args.sessionId,
      message: assistantMessage,
    });

    return ctx.runQuery(sessionQueryRef, { sessionId: args.sessionId });
  },
});

export const refreshMonthlyMatcha = actionGeneric({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const markets = MARKETS.map((market) => market.slug);
    await Promise.all(
      markets.map((marketSlug) =>
        ctx.runAction(scrapeProductRef, {
          marketSlug,
          productCategory: "matcha",
        }),
      ),
    );
    return null;
  },
});
