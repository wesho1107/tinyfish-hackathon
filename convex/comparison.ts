"use node";

import {
  actionGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { v } from "convex/values";

import { buildComparisonResult, buildSummary } from "../core/comparison";
import { answerGroundedQuestion, fetchFlightQuote, fetchProductObservations, generateSessionSummary } from "../core/integrations";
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
const scrapeProductRef = makeFunctionReference<
  "action",
  { marketSlug: string; productCategory: string },
  ProductObservation[]
>("comparison:scrapeProduct");
const refreshFlightRef = makeFunctionReference<
  "action",
  { originSlug: string; destinationSlug: string; travelMonth: string },
  FlightQuote | null
>("comparison:refreshFlightQuote");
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

async function getOrCreateProductObservations(
  ctx: ActionRunner,
  marketSlug: string,
  productCategory: string,
) {
  const cached = await ctx.runQuery(getValidProductRef, {
    marketSlug,
    productCategory,
  });
  if (cached.length > 0) {
    return cached;
  }

  return ctx.runAction(scrapeProductRef, {
    marketSlug,
    productCategory,
  });
}

async function getOrCreateFlightQuote(
  ctx: ActionRunner,
  originSlug: string,
  destinationSlug: string,
  travelMonth: string,
) {
  const cached = await ctx.runQuery(getValidFlightRef, {
    originSlug,
    destinationSlug,
    travelMonth,
  });
  if (cached) {
    return cached;
  }

  return ctx.runAction(refreshFlightRef, {
    originSlug,
    destinationSlug,
    travelMonth,
  });
}

export const createComparisonSession = mutationGeneric({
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
    await ctx.db.insert("comparisonSessions", {
      ...args,
      status: "loading",
      productStatus: "loading",
      flightStatus: "loading",
      summary: "Dispatching concurrent matcha and flight lookups...",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notices: [],
    });
    await ctx.db.insert("chatMessages", {
      messageId: crypto.randomUUID(),
      sessionId: args.sessionId,
      role: "assistant",
      content:
        "Comparison started. I’m checking matcha freshness first, then reusing or refreshing flight data.",
      createdAt: new Date().toISOString(),
    });
    return null;
  },
});

export const updateSessionState = mutationGeneric({
  args: {
    sessionId: v.string(),
    status: v.optional(v.string()),
    productStatus: v.optional(v.string()),
    flightStatus: v.optional(v.string()),
    summary: v.optional(v.string()),
    notices: v.optional(v.array(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = (
      await ctx.db.query("comparisonSessions").collect()
    ).find((entry) => entry.sessionId === args.sessionId);
    if (!session) {
      return null;
    }

    await ctx.db.patch(session._id, {
      ...(args.status ? { status: args.status } : {}),
      ...(args.productStatus ? { productStatus: args.productStatus } : {}),
      ...(args.flightStatus ? { flightStatus: args.flightStatus } : {}),
      ...(args.summary ? { summary: args.summary } : {}),
      ...(args.notices ? { notices: args.notices } : {}),
      updatedAt: new Date().toISOString(),
    });
    return null;
  },
});

export const getValidProductObservations = queryGeneric({
  args: {
    marketSlug: v.string(),
    productCategory: v.string(),
  },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const entries = (await ctx.db.query("productObservations").collect()).filter(
      (entry) =>
        entry.marketSlug === args.marketSlug &&
        entry.productCategory === args.productCategory,
    );

    const now = Date.now();
    return entries
      .filter(
        (entry) =>
          entry.status === "fresh" && new Date(entry.validUntil).getTime() > now,
      )
      .map((entry) => ({
        id: entry.observationId,
        productCategory: entry.productCategory,
        productName: entry.productName,
        brand: entry.brand,
        country: entry.country,
        city: entry.city,
        sourceStoreName: entry.sourceStoreName,
        sourceUrl: entry.sourceUrl,
        sourceDomain: entry.sourceDomain,
        productOriginCountry: entry.productOriginCountry,
        rawPrice: entry.rawPrice,
        rawCurrency: entry.rawCurrency,
        packSizeValue: entry.packSizeValue,
        packSizeUnit: entry.packSizeUnit,
        normalizedUnit: entry.normalizedUnit,
        normalizedQuantity: entry.normalizedQuantity,
        normalizedPriceSGD: entry.normalizedPriceSGD,
        scrapedAt: entry.scrapedAt,
        validUntil: entry.validUntil,
        status: entry.status as "fresh" | "stale" | "error",
      }));
  },
});

export const replaceProductObservations = mutationGeneric({
  args: {
    marketSlug: v.string(),
    productCategory: v.string(),
    observations: v.array(v.any()),
  },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const existing = (await ctx.db.query("productObservations").collect()).filter(
      (entry) =>
        entry.marketSlug === args.marketSlug &&
        entry.productCategory === args.productCategory,
    );

    await Promise.all(existing.map((entry) => ctx.db.delete(entry._id)));
    await Promise.all(
      args.observations.map((observation) =>
        ctx.db.insert("productObservations", {
          observationId: observation.id,
          marketSlug: args.marketSlug,
          productCategory: args.productCategory,
          productName: observation.productName,
          brand: observation.brand,
          country: observation.country,
          city: observation.city,
          sourceStoreName: observation.sourceStoreName,
          sourceUrl: observation.sourceUrl,
          sourceDomain: observation.sourceDomain,
          productOriginCountry: observation.productOriginCountry,
          rawPrice: observation.rawPrice,
          rawCurrency: observation.rawCurrency,
          packSizeValue: observation.packSizeValue,
          packSizeUnit: observation.packSizeUnit,
          normalizedUnit: observation.normalizedUnit,
          normalizedQuantity: observation.normalizedQuantity,
          normalizedPriceSGD: observation.normalizedPriceSGD,
          scrapedAt: observation.scrapedAt,
          validUntil: observation.validUntil,
          status: observation.status,
        }),
      ),
    );

    return args.observations;
  },
});

export const getValidFlightQuote = queryGeneric({
  args: {
    originSlug: v.string(),
    destinationSlug: v.string(),
    travelMonth: v.string(),
  },
  returns: v.union(v.any(), v.null()),
  handler: async (ctx, args) => {
    const quotes = (await ctx.db.query("flightQuotes").collect()).filter(
      (entry) =>
        entry.originMarketSlug === args.originSlug &&
        entry.destinationMarketSlug === args.destinationSlug &&
        entry.travelMonth === args.travelMonth,
    );

    const current = quotes
      .filter(
        (entry) =>
          entry.status === "fresh" && new Date(entry.expiresAt).getTime() > Date.now(),
      )
      .sort(
        (left, right) =>
          new Date(right.searchedAt).getTime() - new Date(left.searchedAt).getTime(),
      )[0];

    if (!current) {
      return null;
    }

    return {
      id: current.quoteId,
      originMarketSlug: current.originMarketSlug,
      destinationMarketSlug: current.destinationMarketSlug,
      travelMonth: current.travelMonth,
      tripType: current.tripType as "return",
      bestPrice: current.bestPrice,
      currency: current.currency,
      normalizedPriceSGD: current.normalizedPriceSGD,
      sourceSite: current.sourceSite as "Skyscanner" | "Trip.com",
      sourceUrl: current.sourceUrl,
      searchedAt: current.searchedAt,
      expiresAt: current.expiresAt,
      status: current.status as "fresh" | "stale" | "error",
    };
  },
});

export const replaceFlightQuote = mutationGeneric({
  args: {
    quote: v.any(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const existing = (await ctx.db.query("flightQuotes").collect()).filter(
      (entry) =>
        entry.originMarketSlug === args.quote.originMarketSlug &&
        entry.destinationMarketSlug === args.quote.destinationMarketSlug &&
        entry.travelMonth === args.quote.travelMonth,
    );

    await Promise.all(existing.map((entry) => ctx.db.delete(entry._id)));
    await ctx.db.insert("flightQuotes", {
      quoteId: args.quote.id,
      originMarketSlug: args.quote.originMarketSlug,
      destinationMarketSlug: args.quote.destinationMarketSlug,
      travelMonth: args.quote.travelMonth,
      tripType: args.quote.tripType,
      bestPrice: args.quote.bestPrice,
      currency: args.quote.currency,
      normalizedPriceSGD: args.quote.normalizedPriceSGD,
      sourceSite: args.quote.sourceSite,
      sourceUrl: args.quote.sourceUrl,
      searchedAt: args.quote.searchedAt,
      expiresAt: args.quote.expiresAt,
      status: args.quote.status,
    });

    return args.quote;
  },
});

export const replaceComparisonResults = mutationGeneric({
  args: {
    sessionId: v.string(),
    results: v.array(v.any()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = (await ctx.db.query("comparisonResults").collect()).filter(
      (entry) => entry.sessionId === args.sessionId,
    );
    await Promise.all(existing.map((entry) => ctx.db.delete(entry._id)));
    await Promise.all(
      args.results.map((result) =>
        ctx.db.insert("comparisonResults", {
          sessionId: args.sessionId,
          destinationSlug: result.destinationSlug,
          localReferencePriceSGD: result.localReferencePriceSGD,
          overseasBestPriceSGD: result.overseasBestPriceSGD,
          travelCostSGD: result.travelCostSGD,
          profitSGD: result.profitSGD,
          breakEvenQuantity: result.breakEvenQuantity,
          profitable: result.profitable,
          confidence: result.confidence,
          coverageNotes: result.coverageNotes,
          productObservations: result.productObservations,
          bestFlightQuote: result.bestFlightQuote,
        }),
      ),
    );
    return null;
  },
});

export const appendChatMessage = mutationGeneric({
  args: {
    sessionId: v.string(),
    message: v.any(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert("chatMessages", {
      messageId: args.message.id,
      sessionId: args.sessionId,
      role: args.message.role,
      content: args.message.content,
      createdAt: args.message.createdAt,
      citations: args.message.citations,
    });
    return null;
  },
});

export const getComparisonSession = queryGeneric({
  args: {
    sessionId: v.string(),
  },
  returns: v.union(v.any(), v.null()),
  handler: async (ctx, args) => {
    const session = (
      await ctx.db.query("comparisonSessions").collect()
    ).find((entry) => entry.sessionId === args.sessionId);
    if (!session) {
      return null;
    }

    const results = (await ctx.db.query("comparisonResults").collect()).filter(
      (entry) => entry.sessionId === args.sessionId,
    );
    const messages = (await ctx.db.query("chatMessages").collect()).filter(
      (entry) => entry.sessionId === args.sessionId,
    );

    return {
      id: session.sessionId,
      originSlug: session.originSlug,
      destinationSlugs: session.destinationSlugs,
      quantity: session.quantity,
      travelMonth: session.travelMonth,
      productCategory: session.productCategory,
      status: session.status,
      productStatus: session.productStatus,
      flightStatus: session.flightStatus,
      summary: session.summary,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      notices: session.notices,
      results: results.map((result) => ({
        destinationSlug: result.destinationSlug,
        localReferencePriceSGD: result.localReferencePriceSGD,
        overseasBestPriceSGD: result.overseasBestPriceSGD,
        travelCostSGD: result.travelCostSGD,
        profitSGD: result.profitSGD,
        breakEvenQuantity: result.breakEvenQuantity,
        profitable: result.profitable,
        confidence: result.confidence as "high" | "medium" | "low",
        coverageNotes: result.coverageNotes,
        productObservations: result.productObservations,
        bestFlightQuote: result.bestFlightQuote,
      })),
      messages: messages
        .sort(
          (left, right) =>
            new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime(),
        )
        .map((message) => ({
          id: message.messageId,
          role: message.role as "assistant" | "user" | "system",
          content: message.content,
          createdAt: message.createdAt,
          citations: message.citations,
        })),
    };
  },
});

export const getDestinationDetails = queryGeneric({
  args: {
    sessionId: v.string(),
    destinationSlug: v.string(),
  },
  returns: v.union(v.any(), v.null()),
  handler: async (ctx, args) => {
    const session = await (
      (await ctx.db.query("comparisonSessions").collect()).find(
        (entry) => entry.sessionId === args.sessionId,
      )
        ? ctx.runQuery(sessionQueryRef, { sessionId: args.sessionId })
        : Promise.resolve(null)
    );
    return (
      session?.results.find(
        (result: ComparisonResult) => result.destinationSlug === args.destinationSlug,
      ) ?? null
    );
  },
});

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

export const submitComparison = actionGeneric({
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

    const productMarketSlugs = [args.originSlug, ...args.destinationSlugs];
    const productEntries = await Promise.all(
      productMarketSlugs.map(async (marketSlug) => [
        marketSlug,
        await getOrCreateProductObservations(ctx, marketSlug, args.productCategory),
      ]),
    );
    await ctx.runMutation(updateSessionRef, {
      sessionId,
      productStatus: "ready",
    });

    const flightEntries = await Promise.all(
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
    await ctx.runMutation(updateSessionRef, {
      sessionId,
      flightStatus: "ready",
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
          destinationObservations: productObservationsByMarket[destinationSlug] ?? [],
          bestFlightQuote: flightQuotesByDestination[destinationSlug] ?? null,
        });
      })
      .filter((result): result is ComparisonResult => Boolean(result));

    const summary = buildSummary({
      quantity: args.quantity,
      origin,
      results,
    });

    await ctx.runMutation(replaceResultsRef, { sessionId, results });
    await ctx.runMutation(updateSessionRef, {
      sessionId,
      status: "ready",
      summary,
      notices: [
        "Matcha observations are refreshed monthly and reused when still valid.",
        "Flight quotes are fetched only on demand and expire after 12 hours.",
      ],
    });

    const session = await ctx.runQuery(sessionQueryRef, { sessionId });
    if (!session) {
      throw new Error("Comparison session disappeared before completion.");
    }

    const enrichedSummary = await generateSessionSummary(session);
    await ctx.runMutation(updateSessionRef, {
      sessionId,
      summary: enrichedSummary,
    });

    return ctx.runQuery(sessionQueryRef, { sessionId });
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
