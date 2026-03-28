import {
  buildDemoChatReply,
  buildDemoSession,
  generateFlightQuote,
  generateProductObservations,
} from "@/core/demo-data";
import type {
  ChatMessage,
  ComparisonSession,
  FlightQuote,
  ProductObservation,
  SubmitComparisonInput,
} from "@/core/contracts";
import { generateSessionSummary } from "@/core/integrations";
import { getMarketBySlug } from "@/core/markets";

type ProductCacheEntry = {
  observations: ProductObservation[];
  validUntil: string;
};

type FlightCacheEntry = {
  quote: FlightQuote;
  expiresAt: string;
};

const globalState = globalThis as typeof globalThis & {
  __matchaDemoSessions?: Map<string, ComparisonSession>;
  __matchaProductCache?: Map<string, ProductCacheEntry>;
  __matchaFlightCache?: Map<string, FlightCacheEntry>;
};

const sessions = globalState.__matchaDemoSessions ?? new Map<string, ComparisonSession>();
const productCache =
  globalState.__matchaProductCache ?? new Map<string, ProductCacheEntry>();
const flightCache =
  globalState.__matchaFlightCache ?? new Map<string, FlightCacheEntry>();

globalState.__matchaDemoSessions = sessions;
globalState.__matchaProductCache = productCache;
globalState.__matchaFlightCache = flightCache;

function isFutureDate(value: string) {
  return new Date(value).getTime() > Date.now();
}

async function hydrateSession(sessionId: string, input: SubmitComparisonInput) {
  const origin = getMarketBySlug(input.originSlug);
  if (!origin) {
    return;
  }

  const productMarkets = [input.originSlug, ...input.destinationSlugs];
  const productEntries = await Promise.all(
    productMarkets.map(async (marketSlug) => {
      const cached = productCache.get(marketSlug);
      if (cached && isFutureDate(cached.validUntil)) {
        return [marketSlug, cached.observations] as const;
      }

      const market = getMarketBySlug(marketSlug);
      if (!market) {
        return [marketSlug, []] as const;
      }

      await new Promise((resolve) => setTimeout(resolve, 350));
      const observations = generateProductObservations(market);
      productCache.set(marketSlug, {
        observations,
        validUntil: observations[0]?.validUntil ?? new Date().toISOString(),
      });
      return [marketSlug, observations] as const;
    }),
  );

  const session = sessions.get(sessionId);
  if (session) {
    sessions.set(sessionId, {
      ...session,
      productStatus: "ready",
      updatedAt: new Date().toISOString(),
    });
  }

  const flightEntries = await Promise.all(
    input.destinationSlugs.map(async (destinationSlug) => {
      const cacheKey = `${input.originSlug}:${destinationSlug}:${input.travelMonth}`;
      const cached = flightCache.get(cacheKey);
      if (cached && isFutureDate(cached.expiresAt)) {
        return [destinationSlug, cached.quote] as const;
      }

      const destination = getMarketBySlug(destinationSlug);
      if (!destination) {
        return [destinationSlug, null] as const;
      }

      await new Promise((resolve) => setTimeout(resolve, 300));
      const quote = generateFlightQuote({
        origin,
        destination,
        travelMonth: input.travelMonth,
      });
      flightCache.set(cacheKey, {
        quote,
        expiresAt: quote.expiresAt,
      });

      return [destinationSlug, quote] as const;
    }),
  );

  const productObservationsByMarket = Object.fromEntries(productEntries);
  const flightQuotesByDestination = Object.fromEntries(flightEntries);
  const completedSession = buildDemoSession(
    input,
    productObservationsByMarket,
    flightQuotesByDestination,
  );
  const summary = await generateSessionSummary(completedSession);

  sessions.set(sessionId, {
    ...completedSession,
    id: sessionId,
    summary,
    messages: completedSession.messages.map((message, index) =>
      index === 0 ? { ...message, content: summary } : message,
    ),
  });
}

export function createDemoSession(input: SubmitComparisonInput) {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const session: ComparisonSession = {
    id,
    originSlug: input.originSlug,
    destinationSlugs: input.destinationSlugs,
    quantity: input.quantity,
    travelMonth: input.travelMonth,
    productCategory: input.productCategory,
    status: "loading",
    productStatus: "loading",
    flightStatus: "loading",
    summary: "Dispatching concurrent matcha and flight lookups...",
    createdAt: now,
    updatedAt: now,
    originObservations: [],
    results: [],
    messages: [
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content:
          "Search started. I’m checking cached matcha observations and 12-hour flight quotes before triggering fresh retrieval.",
        createdAt: now,
      },
    ],
    notices: ["Demo mode is simulating Convex-backed orchestration."],
    marketProgress: [],
  };

  sessions.set(id, session);
  void hydrateSession(id, input).then(() => {
    const hydrated = sessions.get(id);
    if (!hydrated) {
      return;
    }

    sessions.set(id, {
      ...hydrated,
      status: "ready",
      flightStatus: "ready",
      updatedAt: new Date().toISOString(),
    });
  });

  return session;
}

export function getDemoSession(sessionId: string) {
  return sessions.get(sessionId) ?? null;
}

export async function sendDemoChatMessage(sessionId: string, message: string) {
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
  const assistantReply = await generateSessionSummary({
    ...session,
    summary: buildDemoChatReply(session, message),
  });
  const assistantMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: "assistant",
    content: assistantReply,
    createdAt: new Date().toISOString(),
  };

  const updatedSession: ComparisonSession = {
    ...session,
    updatedAt: assistantMessage.createdAt,
    messages: [...session.messages, userMessage, assistantMessage],
  };

  sessions.set(sessionId, updatedSession);
  return updatedSession;
}
