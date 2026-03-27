import type {
  ComparisonResult,
  FlightQuote,
  Market,
  ProductObservation,
} from "@/core/contracts";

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
  if (unitMargin <= 0) {
    return null;
  }

  return Math.ceil(travelCostSGD / unitMargin);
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
  if (destinationObservations.length < 3) {
    coverageNotes.push(
      `Only ${destinationObservations.length} store observation${destinationObservations.length === 1 ? "" : "s"} found in ${destination.city}.`,
    );
  }
  if (!bestFlightQuote) {
    coverageNotes.push(`No valid flight quote available for ${destination.city}.`);
  }

  const confidence =
    destinationObservations.length >= 3 && bestFlightQuote
      ? "high"
      : destinationObservations.length >= 2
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
  const profitableResults = params.results
    .filter((result) => typeof result.profitSGD === "number")
    .sort((left, right) => (right.profitSGD ?? 0) - (left.profitSGD ?? 0));
  const best = profitableResults[0];

  if (!best) {
    return `No destination currently beats ${params.origin.city} once return flight cost is included for ${params.quantity} tins.`;
  }

  return `${best.destinationSlug
    .split("-")
    .slice(0, -1)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")} leads the comparison with an estimated profit of SGD ${best.profitSGD?.toFixed(2)} for ${params.quantity} tins.`;
}
