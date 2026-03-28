import OpenAI from "openai";

import type {
  ComparisonSession,
  FlightQuote,
  Market,
  ProductObservation,
} from "@/core/contracts";

type TinyFishRunStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

type TinyFishRunSnapshot = {
  runId: string;
  status: TinyFishRunStatus;
  result: unknown;
  errorMessage: string | null;
  streamingUrl: string | null;
  raw: unknown;
};

type StoreDiscovery = {
  store: string;
  url: string;
};

type TinyFishRunParams = {
  url: string;
  goal: string;
};

type FlightProgressHandler = (update: {
  stage: string;
  sourceSite?: string;
  completed: number;
  total: number;
  status: "loading" | "ready" | "error";
  detail?: string;
}) => void;

type StoreProgressHandler = (update: {
  total: number;
  completed: number;
  sourceUrl: string;
  sourceStore: string;
  status: "loading" | "ready" | "error";
  detail?: string;
}) => void;

const TINYFISH_BASE_URL =
  process.env.TINYFISH_BASE_URL ?? "https://agent.tinyfish.ai";

const DEFAULT_MATCHA_STORE_LIMIT = Number.parseInt(
  process.env.MATCHA_STORE_SEARCH_LIMIT ?? "2",
  10,
);
const DEFAULT_STORE_BATCH_SIZE = Number.parseInt(
  process.env.TINYFISH_STORE_BATCH_SIZE ?? "2",
  10,
);
const DEFAULT_TINYFISH_TIMEOUT_MS = Number.parseInt(
  process.env.TINYFISH_RUN_TIMEOUT_MS ??
    process.env.TINYFISH_STREAM_TIMEOUT_MS ??
    "720000",
  10,
);
const DEFAULT_TINYFISH_POLL_INTERVAL_MS = Number.parseInt(
  process.env.TINYFISH_POLL_INTERVAL_MS ?? "5000",
  10,
);

function getOpenAIClient() {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }

  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function getTinyFishKey() {
  return process.env.TINYFISH_API_KEY ?? null;
}

function requireOpenAIClient() {
  const client = getOpenAIClient();
  if (!client) {
    throw new Error("Missing OPENAI_API_KEY for live web search and grounded responses.");
  }

  return client;
}

function requireTinyFishKey() {
  const apiKey = getTinyFishKey();
  if (!apiKey) {
    throw new Error("Missing TINYFISH_API_KEY for live scraping.");
  }

  return apiKey;
}

function normalizeStoreLimit() {
  if (Number.isNaN(DEFAULT_MATCHA_STORE_LIMIT)) {
    return 2;
  }

  return Math.min(Math.max(DEFAULT_MATCHA_STORE_LIMIT, 1), 2);
}

function normalizeBatchSize() {
  if (Number.isNaN(DEFAULT_STORE_BATCH_SIZE)) {
    return 2;
  }

  return Math.min(Math.max(DEFAULT_STORE_BATCH_SIZE, 1), 4);
}

function normalizeTimeoutMs() {
  if (Number.isNaN(DEFAULT_TINYFISH_TIMEOUT_MS)) {
    return 720_000;
  }

  return Math.max(DEFAULT_TINYFISH_TIMEOUT_MS, 30_000);
}

function normalizePollIntervalMs() {
  if (Number.isNaN(DEFAULT_TINYFISH_POLL_INTERVAL_MS)) {
    return 5_000;
  }

  return Math.max(DEFAULT_TINYFISH_POLL_INTERVAL_MS, 1_000);
}

function normalizeUrl(value: string) {
  try {
    return new URL(value).toString();
  } catch {
    return null;
  }
}

function getDomainFromUrl(value: string) {
  try {
    return new URL(value).hostname;
  } catch {
    return "unknown-source";
  }
}

function getTinyFishEndpoint() {
  return `${TINYFISH_BASE_URL.replace(/\/+$/, "")}/v1/automation/run-async`;
}

function getTinyFishRunEndpoint(runId: string) {
  return `${TINYFISH_BASE_URL.replace(/\/+$/, "")}/v1/runs/${runId}`;
}

function summarizePayloadShape(value: unknown): unknown {
  if (Array.isArray(value)) {
    return {
      type: "array",
      length: value.length,
      firstItemShape: value.length ? summarizePayloadShape(value[0]) : null,
    };
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
        key,
        Array.isArray(nested)
          ? { type: "array", length: nested.length }
          : nested && typeof nested === "object"
            ? "object"
            : typeof nested,
      ]),
    );
  }

  return typeof value;
}

function chunkArray<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRunIdFromPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const candidate = record.run_id ?? record.runId ?? record.id;
  return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
}

function getResultFromRunPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if ("resultJson" in record) {
    return record.resultJson ?? null;
  }
  if ("result" in record) {
    return record.result ?? null;
  }

  return null;
}

function getStatusFromRunPayload(payload: unknown): TinyFishRunStatus {
  if (!payload || typeof payload !== "object") {
    return "PENDING";
  }

  const record = payload as Record<string, unknown>;
  const candidate = record.status;
  if (
    candidate === "PENDING" ||
    candidate === "RUNNING" ||
    candidate === "COMPLETED" ||
    candidate === "FAILED" ||
    candidate === "CANCELLED"
  ) {
    return candidate;
  }

  return "PENDING";
}

function getErrorMessageFromRunPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (typeof record.error === "string" && record.error) {
    return record.error;
  }
  if (
    typeof record.error === "object" &&
    record.error !== null &&
    "message" in record.error &&
    typeof (record.error as Record<string, unknown>).message === "string"
  ) {
    return (record.error as Record<string, unknown>).message as string;
  }
  if (typeof record.message === "string" && record.message) {
    return record.message;
  }

  return null;
}

function getStreamingUrlFromRunPayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const candidate = record.streaming_url ?? record.streamingUrl;
  return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
}

async function queueTinyFishRun(params: TinyFishRunParams) {
  const apiKey = requireTinyFishKey();
  const endpoint = getTinyFishEndpoint();

  console.log(`[TinyFish] QUEUE ${endpoint} url=${params.url}`);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: params.url,
      goal: params.goal,
      browser_profile_type: "lite",
    }),
  });

  console.log(
    `[TinyFish] Queue response url=${params.url} status=${response.status} ok=${response.ok}`,
  );

  const payload = await response.json().catch(() => null);
  console.log(
    `[TinyFish] Queue payload url=${params.url} payload=${JSON.stringify(payload)}`,
  );

  if (!response.ok) {
    const errorMessage =
      getErrorMessageFromRunPayload(payload) ??
      `TinyFish async queue failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  const runId = getRunIdFromPayload(payload);
  if (!runId) {
    throw new Error(`TinyFish async queue did not return a run ID for ${params.url}`);
  }

  return runId;
}

async function getTinyFishRun(runId: string) {
  const apiKey = requireTinyFishKey();
  const endpoint = getTinyFishRunEndpoint(runId);
  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      "X-API-Key": apiKey,
    },
  });

  const payload = await response.json().catch(() => null);
  console.log(
    `[TinyFish] Poll response runId=${runId} status=${response.status} ok=${response.ok} payloadShape=${JSON.stringify(
      summarizePayloadShape(payload),
    )}`,
  );

  if (!response.ok) {
    const errorMessage =
      getErrorMessageFromRunPayload(payload) ??
      `TinyFish run polling failed with status ${response.status}`;
    throw new Error(errorMessage);
  }

  return {
    runId,
    status: getStatusFromRunPayload(payload),
    result: getResultFromRunPayload(payload),
    errorMessage: getErrorMessageFromRunPayload(payload),
    streamingUrl: getStreamingUrlFromRunPayload(payload),
    raw: payload,
  } satisfies TinyFishRunSnapshot;
}

async function waitForTinyFishRun(params: TinyFishRunParams) {
  const runId = await queueTinyFishRun(params);
  const startedAt = Date.now();
  const timeoutMs = normalizeTimeoutMs();
  const pollMs = normalizePollIntervalMs();
  let attempts = 0;

  while (Date.now() - startedAt < timeoutMs) {
    attempts += 1;
    const snapshot = await getTinyFishRun(runId);

    if (snapshot.streamingUrl) {
      console.log(
        `[TinyFish] Streaming preview runId=${runId} url=${params.url} preview=${snapshot.streamingUrl}`,
      );
    }

    if (snapshot.status === "COMPLETED") {
      console.log(
        `[TinyFish COMPLETE] runId=${runId} url=${params.url} shape=${JSON.stringify(
          summarizePayloadShape(snapshot.result),
        )}`,
      );
      console.log(
        `[TinyFish COMPLETE PAYLOAD] runId=${runId} url=${params.url} payload=${JSON.stringify(snapshot.raw)}`,
      );
      return snapshot;
    }

    if (snapshot.status === "FAILED" || snapshot.status === "CANCELLED") {
      throw new Error(
        snapshot.errorMessage ??
          `TinyFish run ${runId} ended with status ${snapshot.status} for ${params.url}`,
      );
    }

    console.log(
      `[TinyFish] Waiting runId=${runId} url=${params.url} status=${snapshot.status} attempt=${attempts}`,
    );
    await sleep(pollMs);
  }

  throw new Error(`TinyFish run timed out for ${params.url}`);
}

function getTinyFishResult(snapshot: TinyFishRunSnapshot | null) {
  if (!snapshot) {
    return null;
  }

  return snapshot.result;
}

function extractArrayPayload<T>(snapshot: TinyFishRunSnapshot | null, key: string) {
  if (!snapshot) {
    return null;
  }

  const result = getTinyFishResult(snapshot);
  if (
    typeof result === "object" &&
    result !== null &&
    key in result &&
    Array.isArray((result as Record<string, unknown>)[key])
  ) {
    return (result as Record<string, unknown>)[key] as T[];
  }

  return null;
}

function extractObjectPayload<T>(snapshot: TinyFishRunSnapshot | null, key: string) {
  if (!snapshot) {
    return null;
  }

  const result = getTinyFishResult(snapshot);
  if (
    typeof result === "object" &&
    result !== null &&
    key in result &&
    typeof (result as Record<string, unknown>)[key] === "object"
  ) {
    return (result as Record<string, unknown>)[key] as T;
  }

  return null;
}

function extractProductObservation(snapshot: TinyFishRunSnapshot | null) {
  const observation =
    extractObjectPayload<Partial<ProductObservation>>(snapshot, "observation");
  if (observation) {
    return observation;
  }

  const observations =
    extractArrayPayload<Partial<ProductObservation>>(snapshot, "observations") ?? [];
  return observations[0] ?? null;
}

async function discoverMatchaStoreUrls(market: Market) {
  const client = requireOpenAIClient();

  const response = await client.responses.create({
    model: process.env.OPENAI_MODEL ?? "gpt-5.2",
    instructions:
      "You are a shopping research assistant. Use web search to find the top popular stores in the specified market that sell ceremonial matcha powder. Prefer official tea brands, official online shops, and well-known local retailers with product or collection pages that likely show prices. Avoid marketplaces, blogs, directories, and duplicates. Return only valid JSON matching the schema.",
    input: `Find the top ${normalizeStoreLimit()} popular stores or official product pages for ceremonial matcha powder in ${market.city}, ${market.country}. Return store labels and canonical https URLs that are likely scrapeable for current pricing.`,
    include: ["web_search_call.action.sources"],
    parallel_tool_calls: false,
    tools: [
      {
        type: "web_search",
        search_context_size: "medium",
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "matcha_store_urls",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            stores: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                  properties: {
                  store: { type: "string" },
                  url: { type: "string" },
                },
                required: ["store", "url"],
              },
            },
          },
          required: ["stores"],
        },
      },
    },
  });

  const parsed = JSON.parse(response.output_text || "{\"stores\":[]}") as {
    stores?: StoreDiscovery[];
  };

  const deduped = new Map<string, StoreDiscovery>();
  for (const item of parsed.stores ?? []) {
    const normalized = normalizeUrl(item.url);
    if (!normalized) {
      continue;
    }

    if (!deduped.has(normalized)) {
      deduped.set(normalized, {
        store: item.store.trim() || getDomainFromUrl(normalized),
        url: normalized,
      });
    }
  }

  return [...deduped.values()].slice(0, normalizeStoreLimit());
}

function toProductObservation(params: {
  item: Partial<ProductObservation>;
  index: number;
  market: Market;
  source: StoreDiscovery;
  now: Date;
}) {
  const { item, index, market, source, now } = params;
  const rawPrice =
    typeof item.rawPrice === "number"
      ? item.rawPrice
      : typeof item.rawPrice === "string"
        ? Number.parseFloat(item.rawPrice)
        : 0;
  const packSizeValue =
    typeof item.packSizeValue === "number"
      ? item.packSizeValue
      : typeof item.packSizeValue === "string"
        ? Number.parseFloat(item.packSizeValue)
        : 30;
  const normalizedQuantity =
    typeof item.normalizedQuantity === "number"
      ? item.normalizedQuantity
      : typeof item.normalizedQuantity === "string"
        ? Number.parseFloat(item.normalizedQuantity)
        : 1;
  const normalizedPriceSGD =
    typeof item.normalizedPriceSGD === "number"
      ? item.normalizedPriceSGD
      : typeof item.normalizedPriceSGD === "string"
        ? Number.parseFloat(item.normalizedPriceSGD)
        : 0;

  return {
    id: `${market.slug}-${index}`,
    productCategory: "matcha" as const,
    productName: item.productName ?? "Ceremonial Matcha",
    brand: item.brand ?? source.store,
    country: market.country,
    city: market.city,
    sourceStoreName: item.sourceStoreName ?? source.store,
    sourceUrl: normalizeUrl(item.sourceUrl ?? source.url) ?? source.url,
    sourceDomain: item.sourceDomain ?? getDomainFromUrl(item.sourceUrl ?? source.url),
    productOriginCountry: item.productOriginCountry ?? "Japan",
    rawPrice: Number.isFinite(rawPrice) ? rawPrice : 0,
    rawCurrency: item.rawCurrency ?? "USD",
    packSizeValue: Number.isFinite(packSizeValue) ? packSizeValue : 30,
    packSizeUnit: item.packSizeUnit ?? "g",
    normalizedUnit: item.normalizedUnit ?? "30g",
    normalizedQuantity: Number.isFinite(normalizedQuantity) ? normalizedQuantity : 1,
    normalizedPriceSGD: Number.isFinite(normalizedPriceSGD) ? normalizedPriceSGD : 0,
    scrapedAt: now.toISOString(),
    validUntil: new Date(now.getTime() + 32 * 24 * 60 * 60 * 1000).toISOString(),
    status: "fresh" as const,
  };
}

export async function fetchProductObservations(params: {
  market: Market;
  now?: Date;
  onStoreProgress?: StoreProgressHandler;
}): Promise<ProductObservation[]> {
  const now = params.now ?? new Date();

  const stores = await discoverMatchaStoreUrls(params.market);
  if (!stores.length) {
    throw new Error(
      `OpenAI web search did not return any scrapeable matcha store URLs for ${params.market.label}.`,
    );
  }

  console.log(
    `[OpenAI Web Search] ${params.market.label} stores=${JSON.stringify(stores)}`,
  );

  const storeChunks = chunkArray(stores, normalizeBatchSize());
  const liveObservations: Array<{
    item: Partial<ProductObservation>;
    source: StoreDiscovery;
  }> = [];
  const failures: string[] = [];
  let completed = 0;

  for (const [chunkIndex, chunk] of storeChunks.entries()) {
    console.log(
      `[TinyFish] Market ${params.market.label} processing batch ${chunkIndex + 1}/${storeChunks.length} with ${chunk.length} store URLs`,
    );

    const scrapeResults = await Promise.allSettled(
      chunk.map(async (source) => {
        params.onStoreProgress?.({
          total: stores.length,
          completed,
          sourceUrl: source.url,
          sourceStore: source.store,
          status: "loading",
          detail: `Scraping ${source.store}`,
        });

        try {
          const snapshot = await waitForTinyFishRun({
            url: source.url,
            goal: `Extract one currently listed ceremonial matcha product with a visible price from this page. Return ONLY valid JSON. The JSON must have exactly one key called "observation". The value of "observation" must be either null or an object with exactly these fields: productName, brand, sourceStoreName, sourceUrl, sourceDomain, productOriginCountry, rawPrice, rawCurrency, packSizeValue, packSizeUnit, normalizedUnit, normalizedQuantity, normalizedPriceSGD. If this page does not contain a priced ceremonial matcha product, return {"observation": null}.`,
          });
          const observation = extractProductObservation(snapshot);
          return { source, observation };
        } finally {
          completed += 1;
        }
      }),
    );

    for (const result of scrapeResults) {
      if (result.status === "fulfilled") {
        const { source, observation } = result.value;
        params.onStoreProgress?.({
          total: stores.length,
          completed,
          sourceUrl: source.url,
          sourceStore: source.store,
          status: observation ? "ready" : "error",
          detail: observation ? "Observation captured" : "No priced product found",
        });
        if (observation) {
          liveObservations.push({ item: observation, source });
        } else {
          failures.push(`${source.store}: no observation returned`);
        }
      } else {
        const reason =
          result.reason instanceof Error
            ? result.reason.message
            : typeof result.reason === "string"
              ? result.reason
              : "Unknown TinyFish failure";
        failures.push(reason);
      }
    }
  }

  if (failures.length > 0) {
    console.log(
      `[TinyFish] Market ${params.market.label} failures=${JSON.stringify(failures)}`,
    );
  }

  if (!liveObservations.length) {
    throw new Error(
      `TinyFish scraping did not return matcha observations for ${params.market.label}.`,
    );
  }

  return liveObservations.map((entry, index) =>
    toProductObservation({
      item: entry.item,
      index,
      market: params.market,
      source: entry.source,
      now,
    }),
  );
}

export async function fetchFlightQuote(params: {
  origin: Market;
  destination: Market;
  travelMonth: string;
  now?: Date;
  onProgress?: FlightProgressHandler;
}): Promise<FlightQuote> {
  const now = params.now ?? new Date();
  const outboundDate = now.toISOString().slice(0, 10);
  const returnDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const flightSources: Array<{ site: FlightQuote["sourceSite"]; url: string }> = [
    {
      site: "Trip.com",
      url: "https://www.trip.com",
    },
  ];

  let completed = 0;
  const flightResults = await Promise.allSettled(
    flightSources.map(async (source) => {
      params.onProgress?.({
        total: flightSources.length,
        completed,
        sourceSite: source.site,
        stage: `Queued ${source.site}`,
        status: "loading",
        detail: `Querying ${source.site}`,
      });

      try {
        const snapshot = await waitForTinyFishRun({
          url: source.url,
          goal: `Search ${source.site} for the cheapest return flight from ${params.origin.city}, ${params.origin.country} to ${params.destination.city}, ${params.destination.country}. Only consider itineraries departing on ${outboundDate} and returning on ${returnDate}, which is a 7-day duration. Return ONLY valid JSON. The JSON must have exactly one key called "bestQuote". The value of "bestQuote" must be either null or an object containing exactly: bestPrice, currency, normalizedPriceSGD, sourceSite, sourceUrl. Use ${source.site} as the source website.`,
        });
        const quote = extractObjectPayload<Partial<FlightQuote>>(snapshot, "bestQuote");
        return { source, quote };
      } finally {
        completed += 1;
      }
    }),
  );

  const liveQuotes = flightResults
    .filter(
      (result): result is PromiseFulfilledResult<{
        source: { site: FlightQuote["sourceSite"]; url: string };
        quote: Partial<FlightQuote> | null;
      }> =>
        result.status === "fulfilled",
    )
    .map((result) => result.value)
    .flatMap(({ source, quote }) => {
      params.onProgress?.({
        total: flightSources.length,
        completed,
        sourceSite: source.site,
        stage: quote ? `${source.site} quote ready` : `${source.site} returned no quote`,
        status: quote ? "ready" : "error",
        detail: quote ? "Quote captured" : "No quote returned",
      });
      return quote ? [quote] : [];
    })
    .filter(
      (quote): quote is Partial<FlightQuote> & { normalizedPriceSGD: number } =>
        quote !== null &&
        quote !== undefined &&
        typeof quote.normalizedPriceSGD === "number",
    )
    .sort((left, right) => left.normalizedPriceSGD - right.normalizedPriceSGD);

  for (const result of flightResults) {
    if (result.status === "rejected") {
      const reason =
        result.reason instanceof Error
          ? result.reason.message
          : typeof result.reason === "string"
            ? result.reason
            : "Unknown TinyFish failure";
      params.onProgress?.({
        total: flightSources.length,
        completed,
        stage: "Flight source failed",
        status: "error",
        detail: reason,
      });
    }
  }

  const liveQuote = liveQuotes[0];
  if (!liveQuote) {
    throw new Error(
      `TinyFish scraping did not return a live flight quote for ${params.origin.label} to ${params.destination.label} in ${params.travelMonth}.`,
    );
  }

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

export async function generateSessionSummary(session: ComparisonSession) {
  const client = requireOpenAIClient();

  try {
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL ?? "gpt-5.2",
      instructions:
        "You are a grounded comparison analyst. Reply in no more than two short sentences. Use only the provided session JSON. Mention the leading destination and any major caveat only if needed.",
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
  const client = requireOpenAIClient();

  try {
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL ?? "gpt-5.2",
      instructions:
        "Answer only from the provided comparison session. Keep answers short and direct, ideally one or two sentences. If data is missing, say so plainly. Mention sources only when useful.",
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

    return (
      response.output_text ||
      "I could not generate a grounded answer from the current comparison session."
    );
  } catch {
    return "I could not answer from the current live session because the OpenAI response step failed.";
  }
}
