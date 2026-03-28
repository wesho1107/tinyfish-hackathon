"use client";

import { ArrowUpRightIcon } from "lucide-react";

import type { ComparisonSession, ProductObservation } from "@/core/contracts";
import { pickBestObservation } from "@/core/comparison";
import { formatCurrency, formatTimestamp } from "@/core/format";
import { getMarketBySlug } from "@/core/markets";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";

type DetailsSidebarProps = {
  session: ComparisonSession | null;
  selectedSlug: string | null;
};

export function DetailsSidebar({
  session,
  selectedSlug,
}: DetailsSidebarProps) {
  const market = selectedSlug ? getMarketBySlug(selectedSlug) : null;
  const destinationResult =
    session?.results.find((entry) => entry.destinationSlug === selectedSlug) ?? null;
  const isOrigin = Boolean(session && selectedSlug === session.originSlug);
  const observations: ProductObservation[] = isOrigin
    ? session?.originObservations ?? []
    : destinationResult?.productObservations ?? [];
  const bestObservation = pickBestObservation(observations);
  const unitSavings =
    destinationResult?.localReferencePriceSGD !== null &&
    destinationResult?.localReferencePriceSGD !== undefined &&
    destinationResult.overseasBestPriceSGD !== null &&
    destinationResult.overseasBestPriceSGD !== undefined
      ? destinationResult.localReferencePriceSGD - destinationResult.overseasBestPriceSGD
      : null;
  const savingsPositive = typeof unitSavings === "number" && unitSavings > 0;
  const breakEvenTone =
    !destinationResult || destinationResult.breakEvenQuantity === null
      ? "neutral"
      : destinationResult.breakEvenQuantity <= 25
        ? "green"
        : "red";

  function formatRawPrice(value: unknown) {
    const numeric =
      typeof value === "number"
        ? value
        : typeof value === "string"
          ? Number.parseFloat(value)
          : NaN;

    return Number.isFinite(numeric) ? numeric.toFixed(2) : "0.00";
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background/95">
      <div className="border-b border-border/70 px-6 py-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-muted-foreground">
          Evidence panel
        </p>
        <h3 className="mt-2 font-serif text-4xl text-foreground">
          {market ? market.city : "Destination detail"}
        </h3>

        {market ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge
              variant="outline"
              className="rounded-full border-primary/30 bg-primary/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.24em] text-primary"
            >
              {isOrigin
                ? "origin market"
                : `${destinationResult?.confidence ?? "medium"} confidence`}
            </Badge>
            <Badge
              variant="outline"
              className="rounded-full border-border/70 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.24em]"
            >
              {market.country}
            </Badge>
            {bestObservation ? (
              <Badge
                variant="outline"
                className="rounded-full border-primary/25 bg-primary/10 px-3 py-1 text-xs text-primary"
              >
                {isOrigin ? "Local" : "Overseas"} {formatCurrency(bestObservation.normalizedPriceSGD)}
              </Badge>
            ) : null}
            {!isOrigin ? (
              <>
                <Badge
                  variant="outline"
                  className={`rounded-full px-3 py-1 text-xs ${
                    savingsPositive
                      ? "border-primary/25 bg-primary/10 text-primary"
                      : "border-destructive/20 bg-destructive/10 text-destructive"
                  }`}
                >
                  Savings {formatCurrency(unitSavings)}
                </Badge>
                <Badge
                  variant="outline"
                  className="rounded-full border-border/70 bg-background px-3 py-1 text-xs"
                >
                  Flight {formatCurrency(destinationResult?.travelCostSGD ?? null)}
                </Badge>
                <Badge
                  variant="outline"
                  className={`rounded-full px-3 py-1 text-xs ${
                    breakEvenTone === "green"
                      ? "border-primary/25 bg-primary/10 text-primary"
                      : breakEvenTone === "red"
                        ? "border-destructive/20 bg-destructive/10 text-destructive"
                        : "border-border/70 bg-background text-muted-foreground"
                  }`}
                >
                  {destinationResult?.breakEvenQuantity === null
                    ? "No break-even"
                    : `${destinationResult?.breakEvenQuantity} tins`}
                </Badge>
              </>
            ) : (
              <Badge
                variant="outline"
                className="rounded-full border-border/70 bg-background px-3 py-1 text-xs"
              >
                {observations.length} source{observations.length === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-6 py-5">
        {!market ? (
          <div className="flex h-full min-h-[320px] items-center justify-center rounded-[1.5rem] border border-dashed border-primary/20 bg-card/60 px-6 text-center text-sm text-muted-foreground">
            Pick a destination marker or map card to inspect the source evidence.
          </div>
        ) : (
          <section className="flex min-h-0 flex-1 flex-col gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-muted-foreground">
              Sources
            </p>
            <ScrollArea className="min-h-0 flex-1 pr-1">
              <div className="flex flex-col gap-3 pb-6">
                {observations.map((observation) => (
                  <a
                    key={observation.id}
                    href={observation.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="group rounded-[1.25rem] border border-border/60 bg-card p-4 transition hover:border-primary/25 hover:bg-background/90"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="font-serif text-[1.7rem] leading-tight text-foreground">
                          {observation.sourceStoreName}
                        </h4>
                        <p className="mt-1 text-sm leading-5 text-muted-foreground">
                          {observation.productName}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="shrink-0 rounded-full border-primary/25 bg-primary/10 px-3 py-1 text-xs text-primary"
                        >
                          {formatCurrency(observation.normalizedPriceSGD)}
                        </Badge>
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground transition group-hover:border-primary/25 group-hover:text-primary">
                          <ArrowUpRightIcon className="size-4" />
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid gap-1.5">
                      <p className="text-sm text-foreground">
                        <span className="text-muted-foreground">Origin:</span>{" "}
                        {observation.productOriginCountry}
                      </p>
                      <p className="text-base text-foreground">
                        {observation.rawCurrency} {formatRawPrice(observation.rawPrice)} /{" "}
                        {observation.packSizeValue}
                        {observation.packSizeUnit}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Updated {formatTimestamp(observation.scrapedAt)}
                      </p>
                    </div>
                  </a>
                ))}

                {!isOrigin && destinationResult?.bestFlightQuote ? (
                  <a
                    href={destinationResult.bestFlightQuote.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="group rounded-[1.25rem] border border-border/60 bg-card p-4 transition hover:border-primary/25 hover:bg-background/90"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-muted-foreground">
                          Flight evidence
                        </p>
                        <p className="mt-2 text-base text-foreground">
                          {destinationResult.bestFlightQuote.sourceSite}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Expires {formatTimestamp(destinationResult.bestFlightQuote.expiresAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="rounded-full border-border/70 bg-background px-3 py-1 text-xs"
                        >
                          {formatCurrency(destinationResult.bestFlightQuote.normalizedPriceSGD)}
                        </Badge>
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground transition group-hover:border-primary/25 group-hover:text-primary">
                          <ArrowUpRightIcon className="size-4" />
                        </span>
                      </div>
                    </div>
                  </a>
                ) : null}
              </div>
            </ScrollArea>
          </section>
        )}
      </div>
    </div>
  );
}
