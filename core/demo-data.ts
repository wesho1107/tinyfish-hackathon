import {
  buildComparisonResult,
  buildSummary,
  pickBestObservation,
} from "@/core/comparison";
import type {
  ChatMessage,
  ComparisonSession,
  FlightQuote,
  Market,
  ProductObservation,
  SubmitComparisonInput,
} from "@/core/contracts";
import { getMarketBySlug } from "@/core/markets";

const STORE_LIBRARY: Record<string, string[]> = {
  Japan: ["Ippodo", "Marukyu Koyamaen", "Nakamura Tokichi", "Tsujiri"],
  Singapore: ["Craft Tea Fox", "Matchaya", "Hvala", "Kurasu"],
  "South Korea": ["Osulloc", "Tea Tasting Lab", "Leaf Society"],
  Taiwan: ["Wang Tea Lab", "Mountain Tea Room", "Tea Maison"],
  "United Kingdom": ["Matchado", "Whisk House", "Green Ritual"],
  France: ["Maison du Matcha", "Atelier The Vert", "Le Fouet"],
  "United States": ["Kettl", "Rishi Tea", "Mizuba Tea Co."],
};

const COUNTRY_MULTIPLIER: Record<string, number> = {
  Japan: 0.72,
  Singapore: 1.18,
  "South Korea": 0.88,
  Taiwan: 0.83,
  "United Kingdom": 1.12,
  France: 1.08,
  "United States": 1.1,
};

const FLIGHT_PRICE_BASE: Record<string, number> = {
  "kyoto-japan": 460,
  "tokyo-japan": 510,
  "seoul-south-korea": 390,
  "taipei-taiwan": 340,
  "london-united-kingdom": 1160,
  "paris-france": 1185,
  "new-york-united-states": 1480,
  "singapore-singapore": 140,
};

function hashString(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

function toDomain(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function shiftDate(base: Date, hours: number) {
  const date = new Date(base);
  date.setHours(date.getHours() + hours);
  return date.toISOString();
}

export function generateProductObservations(
  market: Market,
  now = new Date(),
): ProductObservation[] {
  const stores = STORE_LIBRARY[market.country] ?? [
    `${market.city} Tea Atelier`,
    `${market.city} Matcha House`,
    `${market.city} Whisk Club`,
  ];
  const multiplier = COUNTRY_MULTIPLIER[market.country] ?? 1;

  return stores.slice(0, 4).map((store, index) => {
    const seed = hashString(`${market.slug}-${store}`);
    const packSizeValue = 30 + (seed % 3) * 10;
    const rawPrice = Number((12 + (seed % 7) * 1.4).toFixed(2));
    const normalizedQuantity = packSizeValue / 30;
    const normalizedPriceSGD = Number(
      (rawPrice * multiplier * normalizedQuantity).toFixed(2),
    );
    const sourceDomain = `${toDomain(store)}.example`;

    return {
      id: `${market.slug}-${index}`,
      productCategory: "matcha",
      productName: "Ceremonial Matcha",
      brand: store,
      country: market.country,
      city: market.city,
      sourceStoreName: store,
      sourceUrl: `https://${sourceDomain}/products/ceremonial-matcha`,
      sourceDomain,
      productOriginCountry: market.country === "Japan" ? "Japan" : "Japan",
      rawPrice,
      rawCurrency: "USD",
      packSizeValue,
      packSizeUnit: "g",
      normalizedUnit: "30g",
      normalizedQuantity,
      normalizedPriceSGD,
      scrapedAt: now.toISOString(),
      validUntil: shiftDate(now, 24 * 32),
      status: "fresh",
    };
  });
}

export function generateFlightQuote(params: {
  origin: Market;
  destination: Market;
  travelMonth: string;
  now?: Date;
}): FlightQuote {
  const now = params.now ?? new Date();
  const base = FLIGHT_PRICE_BASE[params.destination.slug] ?? 600;
  const monthSeed = hashString(`${params.destination.slug}-${params.travelMonth}`);
  const bestPrice = Number((base + (monthSeed % 9) * 22.5).toFixed(2));
  const sourceSite = monthSeed % 2 === 0 ? "Skyscanner" : "Trip.com";
  const sourceUrl =
    sourceSite === "Skyscanner"
      ? `https://www.skyscanner.com/transport/flights/${params.origin.city.toLowerCase()}/${params.destination.city.toLowerCase()}/${params.travelMonth}`
      : `https://www.trip.com/flights/${params.origin.city.toLowerCase()}-${params.destination.city.toLowerCase()}/${params.travelMonth}`;

  return {
    id: `${params.origin.slug}-${params.destination.slug}-${params.travelMonth}`,
    originMarketSlug: params.origin.slug,
    destinationMarketSlug: params.destination.slug,
    travelMonth: params.travelMonth,
    tripType: "return",
    bestPrice,
    currency: "SGD",
    normalizedPriceSGD: bestPrice,
    sourceSite,
    sourceUrl,
    searchedAt: now.toISOString(),
    expiresAt: shiftDate(now, 12),
    status: "fresh",
  };
}

export function buildDemoSession(
  input: SubmitComparisonInput,
  productObservationsByMarket: Record<string, ProductObservation[]>,
  flightQuotesByDestination: Record<string, FlightQuote | null>,
  now = new Date(),
): ComparisonSession {
  const origin = getMarketBySlug(input.originSlug);
  if (!origin) {
    throw new Error(`Unknown origin market: ${input.originSlug}`);
  }

  const originObservations = productObservationsByMarket[input.originSlug] ?? [];
  const results = input.destinationSlugs
    .map((destinationSlug) => {
      const destination = getMarketBySlug(destinationSlug);
      if (!destination) {
        return null;
      }

      return buildComparisonResult({
        destination,
        quantity: input.quantity,
        originObservations,
        destinationObservations: productObservationsByMarket[destinationSlug] ?? [],
        bestFlightQuote: flightQuotesByDestination[destinationSlug] ?? null,
      });
    })
    .filter((result): result is NonNullable<typeof result> => Boolean(result));

  const summary = buildSummary({
    quantity: input.quantity,
    origin,
    results,
  });
  const originBest = pickBestObservation(originObservations);

  const messages: ChatMessage[] = [
    {
      id: "intro",
      role: "assistant",
      content:
        originBest === null
          ? "I can compare destinations once matcha observations land."
          : `Comparison ready. ${summary} Ask about store coverage, margins, or which route has the lowest travel drag.`,
      createdAt: now.toISOString(),
    },
  ];

  return {
    id: crypto.randomUUID(),
    originSlug: input.originSlug,
    destinationSlugs: input.destinationSlugs,
    quantity: input.quantity,
    travelMonth: input.travelMonth,
    productCategory: input.productCategory,
    status: "ready",
    productStatus: "ready",
    flightStatus: "ready",
    summary,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    originObservations,
    results,
    messages,
    notices: [
      "Demo mode is active until Convex, TinyFish, and OpenAI environment variables are configured.",
    ],
    marketProgress: [],
  };
}

export function buildDemoChatReply(session: ComparisonSession, question: string) {
  const normalizedQuestion = question.toLowerCase();
  const breakEvenResults = [...session.results]
    .filter(
      (result): result is typeof result & { breakEvenQuantity: number } =>
        typeof result.breakEvenQuantity === "number",
    )
    .sort((left, right) => left.breakEvenQuantity - right.breakEvenQuantity);

  if (normalizedQuestion.includes("best") || normalizedQuestion.includes("cheapest")) {
    const top = breakEvenResults[0];
    if (!top) {
      return "No destination currently breaks even once flight cost is included, although you can still inspect which market has the lowest overseas sticker price.";
    }

    return `The strongest destination is ${getMarketBySlug(top.destinationSlug)?.label ?? top.destinationSlug}. Its best normalized matcha price is ${top.overseasBestPriceSGD?.toFixed(2)} SGD and the current break-even point is about ${top.breakEvenQuantity} tins.`;
  }

  if (normalizedQuestion.includes("break")) {
    const firstBreakEven = breakEvenResults[0];
    if (!firstBreakEven) {
      return "There is no break-even quantity right now because the flight-adjusted margin is not positive.";
    }

    return `${getMarketBySlug(firstBreakEven.destinationSlug)?.city ?? "That destination"} breaks even at around ${firstBreakEven.breakEvenQuantity} tins using the cheapest current return fare.`;
  }

  return `${session.summary} The current answer is based only on stored store observations and cached flight quotes attached to this session.`;
}
