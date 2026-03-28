import {
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { v } from "convex/values";

import type { ComparisonResult, ComparisonSession } from "../core/contracts";

const sessionQueryRef = makeFunctionReference<
  "query",
  { sessionId: string },
  ComparisonSession | null
>("comparison:getComparisonSession");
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
    const now = Date.now();
    const entries = await ctx.db
      .query("productObservations")
      .withIndex("by_marketSlug_and_productCategory", (q) =>
        q.eq("marketSlug", args.marketSlug),
      )
      .collect();

    return entries
      .filter((entry) => entry.productCategory === args.productCategory)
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

export const upsertProductObservations = mutationGeneric({
  args: {
    marketSlug: v.string(),
    productCategory: v.string(),
    observations: v.array(v.any()),
  },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    for (const observation of args.observations) {
      const sourceKey = `${observation.sourceUrl}::${observation.productName}::${observation.packSizeValue}${observation.packSizeUnit}`;
      const existingEntries = await ctx.db
        .query("productObservations")
        .withIndex("by_marketSlug_and_productCategory_and_sourceKey", (q) =>
          q.eq("marketSlug", args.marketSlug),
        )
        .collect();
      const existing =
        existingEntries.find(
          (entry) =>
            entry.productCategory === args.productCategory && entry.sourceKey === sourceKey,
        ) ?? null;

      const nextDocument = {
        observationId: observation.id,
        marketSlug: args.marketSlug,
        sourceKey,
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
      };

      if (existing) {
        await ctx.db.patch(existing._id, nextDocument);
      } else {
        await ctx.db.insert("productObservations", nextDocument);
      }
    }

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
      originObservations: [],
      notices: session.notices,
      marketProgress: [],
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
