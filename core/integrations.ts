import OpenAI from "openai";

import {
  buildDemoChatReply,
  generateFlightQuote,
  generateProductObservations,
} from "@/core/demo-data";
import type {
  ComparisonSession,
  FlightQuote,
  Market,
  ProductObservation,
} from "@/core/contracts";

type TinyFishEvent = {
  event: string;
  data: unknown;
};

const TINYFISH_BASE_URL =
  process.env.TINYFISH_BASE_URL ?? "https://api.tinyfish.ai";

function getOpenAIClient() {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }

  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function getTinyFishKey() {
  return process.env.TINYFISH_API_KEY ?? null;
}

async function runTinyFishSse(goal: string) {
  const apiKey = getTinyFishKey();
  if (!apiKey) {
    return null;
  }

  const response = await fetch(`${TINYFISH_BASE_URL}/api/v1/automation/run-sse`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      goal,
      browser_profile_type: "lite",
      output_schema: {
        type: "object",
      },
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`TinyFish request failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const events: TinyFishEvent[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });

    while (buffer.includes("\n\n")) {
      const boundary = buffer.indexOf("\n\n");
      const rawEvent = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);

      let event = "message";
      const dataLines: string[] = [];
      for (const line of rawEvent.split("\n")) {
        if (line.startsWith("event:")) {
          event = line.slice(6).trim();
        }
        if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }

      const rawData = dataLines.join("\n");
      let parsedData: unknown = rawData;
      try {
        parsedData = JSON.parse(rawData);
      } catch {
        parsedData = rawData;
      }
      events.push({ event, data: parsedData });
    }
  }

  return events;
}

function extractArrayPayload<T>(events: TinyFishEvent[] | null, key: string) {
  if (!events) {
    return null;
  }

  for (const entry of [...events].reverse()) {
    if (
      typeof entry.data === "object" &&
      entry.data !== null &&
      key in entry.data &&
      Array.isArray((entry.data as Record<string, unknown>)[key])
    ) {
      return (entry.data as Record<string, unknown>)[key] as T[];
    }
  }

  return null;
}

function extractObjectPayload<T>(events: TinyFishEvent[] | null, key: string) {
  if (!events) {
    return null;
  }

  for (const entry of [...events].reverse()) {
    if (
      typeof entry.data === "object" &&
      entry.data !== null &&
      key in entry.data &&
      typeof (entry.data as Record<string, unknown>)[key] === "object"
    ) {
      return (entry.data as Record<string, unknown>)[key] as T;
    }
  }

  return null;
}

export async function fetchProductObservations(params: {
  market: Market;
  now?: Date;
}): Promise<ProductObservation[]> {
  const now = params.now ?? new Date();

  try {
    const events = await runTinyFishSse(
      `Find 3 to 5 reputable stores in ${params.market.city}, ${params.market.country} selling ceremonial matcha. Return JSON with key "observations" and items containing: productName, brand, sourceStoreName, sourceUrl, sourceDomain, productOriginCountry, rawPrice, rawCurrency, packSizeValue, packSizeUnit, normalizedUnit, normalizedQuantity, normalizedPriceSGD.`,
    );
    const liveObservations = extractArrayPayload<Partial<ProductObservation>>(
      events,
      "observations",
    );

    if (liveObservations?.length) {
      return liveObservations.map((item, index) => ({
        id: `${params.market.slug}-${index}`,
        productCategory: "matcha",
        productName: item.productName ?? "Ceremonial Matcha",
        brand: item.brand ?? item.sourceStoreName ?? `Store ${index + 1}`,
        country: params.market.country,
        city: params.market.city,
        sourceStoreName: item.sourceStoreName ?? `Store ${index + 1}`,
        sourceUrl: item.sourceUrl ?? `https://${params.market.slug}.example`,
        sourceDomain: item.sourceDomain ?? `${params.market.slug}.example`,
        productOriginCountry: item.productOriginCountry ?? "Japan",
        rawPrice: item.rawPrice ?? 0,
        rawCurrency: item.rawCurrency ?? "USD",
        packSizeValue: item.packSizeValue ?? 30,
        packSizeUnit: item.packSizeUnit ?? "g",
        normalizedUnit: item.normalizedUnit ?? "30g",
        normalizedQuantity: item.normalizedQuantity ?? 1,
        normalizedPriceSGD: item.normalizedPriceSGD ?? 0,
        scrapedAt: now.toISOString(),
        validUntil: new Date(now.getTime() + 32 * 24 * 60 * 60 * 1000).toISOString(),
        status: "fresh",
      }));
    }
  } catch {
    // Fall back to deterministic demo data when live scraping is unavailable.
  }

  return generateProductObservations(params.market, now);
}

export async function fetchFlightQuote(params: {
  origin: Market;
  destination: Market;
  travelMonth: string;
  now?: Date;
}): Promise<FlightQuote> {
  const now = params.now ?? new Date();

  try {
    const events = await runTinyFishSse(
      `Search Skyscanner and Trip.com for the cheapest return flight from ${params.origin.city}, ${params.origin.country} to ${params.destination.city}, ${params.destination.country} within ${params.travelMonth}. Return JSON with key "bestQuote" containing: bestPrice, currency, normalizedPriceSGD, sourceSite, sourceUrl.`,
    );
    const liveQuote = extractObjectPayload<Partial<FlightQuote>>(events, "bestQuote");
    if (liveQuote && typeof liveQuote.normalizedPriceSGD === "number") {
      return {
        id: `${params.origin.slug}-${params.destination.slug}-${params.travelMonth}`,
        originMarketSlug: params.origin.slug,
        destinationMarketSlug: params.destination.slug,
        travelMonth: params.travelMonth,
        tripType: "return",
        bestPrice: liveQuote.bestPrice ?? liveQuote.normalizedPriceSGD,
        currency: liveQuote.currency ?? "SGD",
        normalizedPriceSGD: liveQuote.normalizedPriceSGD,
        sourceSite: liveQuote.sourceSite ?? "Skyscanner",
        sourceUrl: liveQuote.sourceUrl ?? "https://www.skyscanner.com",
        searchedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString(),
        status: "fresh",
      };
    }
  } catch {
    // Fall back to deterministic demo data when live scraping is unavailable.
  }

  return generateFlightQuote(params);
}

export async function generateSessionSummary(session: ComparisonSession) {
  const client = getOpenAIClient();
  if (!client) {
    return session.summary;
  }

  try {
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL ?? "gpt-5.2",
      instructions:
        "You are a grounded comparison analyst. Summarize only from the provided session JSON. Be concise and mention best destination, travel drag, and any coverage caveats.",
      input: JSON.stringify(session),
    });

    return response.output_text || session.summary;
  } catch {
    return session.summary;
  }
}

export async function answerGroundedQuestion(
  session: ComparisonSession,
  message: string,
) {
  const client = getOpenAIClient();
  if (!client) {
    return buildDemoChatReply(session, message);
  }

  try {
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL ?? "gpt-5.2",
      instructions:
        "You answer only from the provided comparison session. If the data is missing, say so plainly. Mention sources when useful.",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Session JSON:\n${JSON.stringify(session, null, 2)}`,
            },
            {
              type: "input_text",
              text: `User question: ${message}`,
            },
          ],
        },
      ],
    });

    return response.output_text || buildDemoChatReply(session, message);
  } catch {
    return buildDemoChatReply(session, message);
  }
}
