import type {
  ComparisonResult,
  FlightQuote,
  Market,
  ProductObservation,
} from "@/core/contracts";
import { getMarketBySlug } from "@/core/markets";

export function pickBestObservation(observations: ProductObservation[]) {
  return [...observations].sort(
    (left, right) => left.normalizedPriceSGD - right.normalizedPriceSGD,
  )[0] ?? null;
}

export function calculateBreakEvenQuantity(
  localReferencePriceSGD: number | null,
  overseasBestPriceSGD: number | null,
  travelCostSGD: number | null,
) {
  if (
    localReferencePriceSGD === null ||
    overseasBestPriceSGD === null ||
    travelCostSGD === null
  ) {
    return null;
  }

  const unitMargin = localReferencePriceSGD - overseasBestPriceSGD;
  if (unitMargin <= 0.01) {
    return null;
  }

  return Math.max(1, Math.ceil(travelCostSGD / unitMargin));
}

export function calculateProfit(
  localReferencePriceSGD: number | null,
  overseasBestPriceSGD: number | null,
  quantity: number,
  travelCostSGD: number | null,
) {
  if (
    localReferencePriceSGD === null ||
    overseasBestPriceSGD === null ||
    travelCostSGD === null
  ) {
    return null;
  }

  return Number(
    (
      (localReferencePriceSGD - overseasBestPriceSGD) * quantity -
      travelCostSGD
    ).toFixed(2),
  );
}

export function buildComparisonResult(params: {
  destination: Market;
  quantity: number;
  originObservations: ProductObservation[];
  destinationObservations: ProductObservation[];
  bestFlightQuote: FlightQuote | null;
}): ComparisonResult {
  const {
    destination,
    quantity,
    originObservations,
    destinationObservations,
    bestFlightQuote,
  } = params;
  const originBest = pickBestObservation(originObservations);
  const destinationBest = pickBestObservation(destinationObservations);
  const localReferencePriceSGD = originBest?.normalizedPriceSGD ?? null;
  const overseasBestPriceSGD = destinationBest?.normalizedPriceSGD ?? null;
  const travelCostSGD = bestFlightQuote?.normalizedPriceSGD ?? null;
  const profitSGD = calculateProfit(
    localReferencePriceSGD,
    overseasBestPriceSGD,
    quantity,
    travelCostSGD,
  );
  const breakEvenQuantity = calculateBreakEvenQuantity(
    localReferencePriceSGD,
    overseasBestPriceSGD,
    travelCostSGD,
  );

  const coverageNotes: string[] = [];
  if (destinationObservations.length < 2) {
    coverageNotes.push(
      `Only ${destinationObservations.length} store observation${destinationObservations.length === 1 ? "" : "s"} found in ${destination.city}.`,
    );
  }
  if (!bestFlightQuote) {
    coverageNotes.push(`No valid flight quote available for ${destination.city}.`);
  }

  const confidence =
    destinationObservations.length >= 2 && bestFlightQuote
      ? "high"
      : destinationObservations.length >= 1
        ? "medium"
        : "low";

  return {
    destinationSlug: destination.slug,
    localReferencePriceSGD,
    overseasBestPriceSGD,
    travelCostSGD,
    profitSGD,
    breakEvenQuantity,
    profitable: (profitSGD ?? -Infinity) > 0,
    confidence,
    coverageNotes,
    productObservations: destinationObservations.sort(
      (left, right) => left.normalizedPriceSGD - right.normalizedPriceSGD,
    ),
    bestFlightQuote,
  };
}

export function buildSummary(params: {
  quantity: number;
  origin: Market;
  results: ComparisonResult[];
}) {
  const bestBreakEven = params.results
    .filter(
      (result): result is ComparisonResult & { breakEvenQuantity: number } =>
        typeof result.breakEvenQuantity === "number",
    )
    .sort((left, right) => left.breakEvenQuantity - right.breakEvenQuantity)[0];

  if (!bestBreakEven) {
    const cheapest = [...params.results]
      .filter(
        (result): result is ComparisonResult & { overseasBestPriceSGD: number } =>
          typeof result.overseasBestPriceSGD === "number",
      )
      .sort(
        (left, right) => left.overseasBestPriceSGD - right.overseasBestPriceSGD,
      )[0];

    if (!cheapest) {
      return `Waiting on enough pricing evidence to compare against ${params.origin.city}.`;
    }

    return `${getMarketBySlug(cheapest.destinationSlug)?.city ?? "That destination"} has the lowest overseas sticker price right now, but none of the routes break even once return flight cost is included.`;
  }

  const bestLabel =
    getMarketBySlug(bestBreakEven.destinationSlug)?.city ?? "That destination";
  return `${bestLabel} currently has the fastest break-even path at roughly ${bestBreakEven.breakEvenQuantity} tins, based on the cheapest return fare and the strongest observed price gap.`;
}
