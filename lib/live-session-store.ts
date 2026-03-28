import { buildSummary, buildComparisonResult } from "@/core/comparison";
import type {
  ChatMessage,
  ComparisonResult,
  ComparisonSession,
  FlightQuote,
  MarketProgress,
  ProductObservation,
  SubmitComparisonInput,
} from "@/core/contracts";
import {
  answerGroundedQuestion,
  fetchFlightQuote,
  fetchProductObservations,
  generateSessionSummary,
} from "@/core/integrations";
import { getMarketBySlug } from "@/core/markets";
import {
  getStoredProductObservations,
  hasConvexDeployment,
  saveProductObservationsToConvex,
} from "@/lib/convex-client";

type ProductCacheEntry = {
  observations: ProductObservation[];
  validUntil: string;
};

type FlightCacheEntry = {
  quote: FlightQuote;
  expiresAt: string;
};

const globalState = globalThis as typeof globalThis & {
  __matchaLiveSessions?: Map<string, ComparisonSession>;
  __matchaLiveProductCache?: Map<string, ProductCacheEntry>;
  __matchaLiveFlightCache?: Map<string, FlightCacheEntry>;
};

const sessions = globalState.__matchaLiveSessions ?? new Map<string, ComparisonSession>();
const productCache =
  globalState.__matchaLiveProductCache ?? new Map<string, ProductCacheEntry>();
const flightCache =
  globalState.__matchaLiveFlightCache ?? new Map<string, FlightCacheEntry>();

globalState.__matchaLiveSessions = sessions;
globalState.__matchaLiveProductCache = productCache;
globalState.__matchaLiveFlightCache = flightCache;

function isFutureDate(value: string) {
  return new Date(value).getTime() > Date.now();
}

function getObservationPoolKey(observation: ProductObservation) {
  return `${observation.sourceUrl}::${observation.productName}::${observation.packSizeValue}${observation.packSizeUnit}`;
}

function mergeObservationPool(observations: ProductObservation[]) {
  const pooled = new Map<string, ProductObservation>();
  for (const observation of observations) {
    const key = getObservationPoolKey(observation);
    const existing = pooled.get(key);
    if (
      !existing ||
      new Date(observation.scrapedAt).getTime() > new Date(existing.scrapedAt).getTime()
    ) {
      pooled.set(key, observation);
    }
  }

  return [...pooled.values()].sort(
    (left, right) => left.normalizedPriceSGD - right.normalizedPriceSGD,
  );
}

function createInitialMarketProgress(input: SubmitComparisonInput): MarketProgress[] {
  const marketSlugs = [input.originSlug, ...input.destinationSlugs];
  return marketSlugs.map((marketSlug) => {
    const market = getMarketBySlug(marketSlug);
    return {
      marketSlug,
      label: market?.label ?? marketSlug,
      productStatus: "loading",
      flightStatus: marketSlug === input.originSlug ? "idle" : "loading",
      stage:
        marketSlug === input.originSlug
          ? "Queueing stores"
          : "Queueing stores and fare",
      sourceCount: 0,
      completedSources: 0,
    };
  });
}

function patchSession(
  sessionId: string,
  updater: (session: ComparisonSession) => ComparisonSession,
) {
  const current = sessions.get(sessionId);
  if (!current) {
    return null;
  }

  const next = updater(current);
  sessions.set(sessionId, {
    ...next,
    updatedAt: new Date().toISOString(),
  });
  return sessions.get(sessionId) ?? null;
}

function updateMarketProgress(
  sessionId: string,
  marketSlug: string,
  updater: (entry: MarketProgress) => MarketProgress,
) {
  return patchSession(sessionId, (session) => ({
    ...session,
    marketProgress: session.marketProgress.map((entry) =>
      entry.marketSlug === marketSlug ? updater(entry) : entry,
    ),
  }));
}

async function resolveProductMarket(
  sessionId: string,
  marketSlug: string,
) {
  const market = getMarketBySlug(marketSlug);
  if (!market) {
    throw new Error(`Unknown market ${marketSlug}`);
  }

  let storedObservations: ProductObservation[] = [];
  if (hasConvexDeployment()) {
    try {
      storedObservations = await getStoredProductObservations(marketSlug, "matcha");
    } catch (error) {
      console.log(
        `[Backend] Convex product read failed for ${marketSlug}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  }

  if (storedObservations.length > 0) {
    updateMarketProgress(sessionId, marketSlug, (entry) => ({
      ...entry,
      productStatus: "loading",
      stage: `Loaded ${storedObservations.length} saved source${storedObservations.length === 1 ? "" : "s"}`,
      sourceCount: storedObservations.length,
      completedSources: storedObservations.length,
      error: undefined,
    }));
  }

  const cached = productCache.get(marketSlug);
  if (cached && isFutureDate(cached.validUntil)) {
    console.log(`[Backend] Product cache hit for ${marketSlug}`);
    storedObservations = mergeObservationPool([...storedObservations, ...cached.observations]);
    updateMarketProgress(sessionId, marketSlug, (entry) => ({
      ...entry,
      productStatus: "loading",
      stage: `Loaded ${storedObservations.length} pooled source${storedObservations.length === 1 ? "" : "s"}`,
      sourceCount: storedObservations.length,
      completedSources: storedObservations.length,
      error: undefined,
    }));
  }

  updateMarketProgress(sessionId, marketSlug, (entry) => ({
    ...entry,
    productStatus: "loading",
    stage: storedObservations.length
      ? "Refreshing 2 stores"
      : "Finding 2 stores",
    sourceCount: Math.max(entry.sourceCount, storedObservations.length),
    completedSources: storedObservations.length,
    error: undefined,
  }));

  const observations = await fetchProductObservations({
    market,
    onStoreProgress: (progress) => {
      updateMarketProgress(sessionId, marketSlug, (entry) => ({
        ...entry,
        productStatus: progress.status === "ready" ? "ready" : "loading",
        stage: `${progress.sourceStore}: ${progress.detail ?? progress.status}`,
        sourceCount: Math.max(entry.sourceCount, storedObservations.length + progress.total),
        completedSources: storedObservations.length + progress.completed,
      }));
    },
  });

  if (hasConvexDeployment()) {
    try {
      await saveProductObservationsToConvex(marketSlug, "matcha", observations);
      storedObservations = await getStoredProductObservations(marketSlug, "matcha");
    } catch (error) {
      console.log(
        `[Backend] Convex product write failed for ${marketSlug}: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  }

  const pooledObservations = mergeObservationPool([...storedObservations, ...observations]);

  productCache.set(marketSlug, {
    observations: pooledObservations,
    validUntil: pooledObservations[0]?.validUntil ?? new Date().toISOString(),
  });
  updateMarketProgress(sessionId, marketSlug, (entry) => ({
    ...entry,
    productStatus: "ready",
    stage: `Ready with ${pooledObservations.length} pooled sources`,
    sourceCount: Math.max(entry.sourceCount, pooledObservations.length),
    completedSources: Math.max(entry.sourceCount, pooledObservations.length),
    error: undefined,
  }));
  return pooledObservations;
}

async function resolveFlightMarket(
  sessionId: string,
  originSlug: string,
  destinationSlug: string,
  travelMonth: string,
) {
  const cacheKey = `${originSlug}:${destinationSlug}:${travelMonth}`;
  const cached = flightCache.get(cacheKey);
  if (cached && isFutureDate(cached.expiresAt)) {
    console.log(`[Backend] Flight cache hit for ${cacheKey}`);
    updateMarketProgress(sessionId, destinationSlug, (entry) => ({
      ...entry,
      flightStatus: "ready",
      stage: "Using cached return fare",
      error: undefined,
    }));
    return cached.quote;
  }

  const origin = getMarketBySlug(originSlug);
  const destination = getMarketBySlug(destinationSlug);
  if (!origin || !destination) {
    throw new Error(`Unknown route ${originSlug} -> ${destinationSlug}`);
  }

  updateMarketProgress(sessionId, destinationSlug, (entry) => ({
    ...entry,
    flightStatus: "loading",
    stage: "Checking Trip.com",
    error: undefined,
  }));

  const quote = await fetchFlightQuote({
    origin,
    destination,
    travelMonth,
    onProgress: (progress) => {
      updateMarketProgress(sessionId, destinationSlug, (entry) => ({
        ...entry,
        flightStatus: progress.status === "ready" ? "ready" : "loading",
        stage: progress.detail
          ? `${progress.sourceSite ?? "Flight"}: ${progress.detail}`
          : progress.stage,
        error: undefined,
      }));
    },
  });

  flightCache.set(cacheKey, {
    quote,
    expiresAt: quote.expiresAt,
  });
  updateMarketProgress(sessionId, destinationSlug, (entry) => ({
    ...entry,
    flightStatus: "ready",
    stage: `Fare ready from ${quote.sourceSite}`,
    error: undefined,
  }));
  return quote;
}

async function processLiveSession(sessionId: string, input: SubmitComparisonInput) {
  const origin = getMarketBySlug(input.originSlug);
  if (!origin) {
    patchSession(sessionId, (session) => ({
      ...session,
      status: "error",
      summary: `Unknown origin market: ${input.originSlug}`,
    }));
    return;
  }

  try {
    const productMarketSlugs = [input.originSlug, ...input.destinationSlugs];
    const productSettled = await Promise.allSettled(
      productMarketSlugs.map(async (marketSlug) => [
        marketSlug,
        await resolveProductMarket(sessionId, marketSlug),
      ]),
    );

    const productObservationsByMarket = Object.fromEntries(
      productSettled
        .filter(
          (
            result,
          ): result is PromiseFulfilledResult<[string, ProductObservation[]]> =>
            result.status === "fulfilled",
        )
        .map((result) => result.value),
    ) as Record<string, ProductObservation[]>;

    const productFailures = productSettled.flatMap((result, index) => {
      if (result.status === "fulfilled") {
        return [];
      }

      const marketSlug = productMarketSlugs[index];
      const message =
        result.reason instanceof Error
          ? result.reason.message
          : typeof result.reason === "string"
            ? result.reason
            : "Unknown product scraping failure";

      updateMarketProgress(sessionId, marketSlug, (entry) => ({
        ...entry,
        productStatus: "error",
        stage: "Matcha failed",
        error: message,
      }));
      return [`${marketSlug}: ${message}`];
    });

    patchSession(sessionId, (session) => ({
      ...session,
      productStatus: productFailures.length ? "error" : "ready",
      status: productFailures.length ? "partial" : "partial",
      summary: productFailures.length
        ? "Matcha partial. Checking fare."
        : "Matcha ready. Checking fare.",
    }));

    const flightSettled = await Promise.allSettled(
      input.destinationSlugs.map(async (destinationSlug) => [
        destinationSlug,
        await resolveFlightMarket(
          sessionId,
          input.originSlug,
          destinationSlug,
          input.travelMonth,
        ),
      ]),
    );

    const successfulFlightEntries: Array<[string, FlightQuote | null]> = [];
    for (const result of flightSettled) {
      if (result.status === "fulfilled") {
        successfulFlightEntries.push(result.value as [string, FlightQuote | null]);
      }
    }
    const flightQuotesByDestination = Object.fromEntries(
      successfulFlightEntries,
    ) as Record<string, FlightQuote | null>;

    const flightFailures = flightSettled.flatMap((result, index) => {
      if (result.status === "fulfilled") {
        return [];
      }

      const destinationSlug = input.destinationSlugs[index];
      const message =
        result.reason instanceof Error
          ? result.reason.message
          : typeof result.reason === "string"
            ? result.reason
            : "Unknown flight scraping failure";

      updateMarketProgress(sessionId, destinationSlug, (entry) => ({
        ...entry,
        flightStatus: "error",
        stage: "Fare failed",
        error: message,
      }));
      return [`${destinationSlug}: ${message}`];
    });

    const originObservations = productObservationsByMarket[input.originSlug] ?? [];
    const results = input.destinationSlugs
      .map((destinationSlug) => {
        const destination = getMarketBySlug(destinationSlug);
        if (!destination || originObservations.length === 0) {
          return null;
        }

        const destinationObservations =
          productObservationsByMarket[destinationSlug] ?? [];
        if (!destinationObservations.length) {
          return null;
        }

        return buildComparisonResult({
          destination,
          quantity: input.quantity,
          originObservations,
          destinationObservations,
          bestFlightQuote: flightQuotesByDestination[destinationSlug] ?? null,
        });
      })
      .filter((result): result is ComparisonResult => Boolean(result));

    const baseSummary =
      results.length > 0
        ? buildSummary({
            quantity: input.quantity,
            origin,
            results,
          })
        : "No destinations produced enough live data to compare yet.";

    const failureNotices = [
      ...productFailures,
      ...flightFailures,
    ];

    const nextStatus =
      failureNotices.length > 0
        ? results.length > 0
          ? "partial"
          : "error"
        : "ready";

    patchSession(sessionId, (session) => ({
      ...session,
      originObservations,
      results,
      status: nextStatus,
      productStatus: productFailures.length ? "error" : "ready",
      flightStatus: flightFailures.length ? "error" : "ready",
      summary: baseSummary,
      notices: failureNotices,
      marketProgress: session.marketProgress.map((entry) => ({
        ...entry,
        stage:
          entry.productStatus === "ready" &&
          (entry.marketSlug === input.originSlug || entry.flightStatus === "ready")
            ? "Ready"
            : entry.stage,
      })),
    }));

    const current = sessions.get(sessionId);
    if (current) {
      const enrichedSummary = await generateSessionSummary(current);
      patchSession(sessionId, (session) => ({
        ...session,
        summary: enrichedSummary,
        messages: session.messages.length
          ? [{ ...session.messages[0], content: enrichedSummary }, ...session.messages.slice(1)]
          : session.messages,
      }));
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Live comparison failed while calling external providers.";

    patchSession(sessionId, (session) => ({
      ...session,
      status: "error",
      summary: message,
      notices: [...session.notices, message],
      marketProgress: session.marketProgress.map((entry) => ({
        ...entry,
        stage: entry.error ? entry.stage : "Stopped",
      })),
    }));
  }
}

export function createLiveSession(input: SubmitComparisonInput) {
  const now = new Date().toISOString();
  const sessionId = crypto.randomUUID();
  const session: ComparisonSession = {
    id: sessionId,
    originSlug: input.originSlug,
    destinationSlugs: input.destinationSlugs,
    quantity: input.quantity,
    travelMonth: input.travelMonth,
    productCategory: input.productCategory,
    status: "loading",
    productStatus: "loading",
    flightStatus: "loading",
    summary: "Starting jobs",
    createdAt: now,
    updatedAt: now,
    originObservations: [],
    results: [],
    messages: [
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content:
          "Starting jobs.",
        createdAt: now,
      },
    ],
    notices: [],
    marketProgress: createInitialMarketProgress(input),
  };

  sessions.set(sessionId, session);
  void processLiveSession(sessionId, input);
  return session;
}

export function getLiveSession(sessionId: string) {
  return sessions.get(sessionId) ?? null;
}

export async function sendLiveChatMessage(sessionId: string, message: string) {
  const session = sessions.get(sessionId);
  if (!session) {
    throw new Error("Session not found.");
  }

  const now = new Date().toISOString();
  const userMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: "user",
    content: message,
    createdAt: now,
  };
  patchSession(sessionId, (current) => ({
    ...current,
    messages: [...current.messages, userMessage],
  }));

  const refreshedSession = sessions.get(sessionId);
  if (!refreshedSession) {
    throw new Error("Session not found.");
  }

  const assistantContent = await answerGroundedQuestion(refreshedSession, message);
  const assistantMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: assistantContent,
    createdAt: new Date().toISOString(),
  };

  patchSession(sessionId, (current) => ({
    ...current,
    messages: [...current.messages, assistantMessage],
  }));

  return sessions.get(sessionId) ?? null;
}
