"use client";

import { useState } from "react";

import type { ComparisonSession } from "@/core/contracts";
import { formatCurrency } from "@/core/format";
import { getMarketBySlug } from "@/core/markets";
import AceternityWorldMap from "@/components/ui/world-map";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";

function projectPoint(lat: number, lng: number) {
  const x = ((lng + 180) / 360) * 100;
  const y = ((90 - lat) / 180) * 100;
  return { x, y };
}

type WorldMapProps = {
  session: ComparisonSession | null;
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
  disabled?: boolean;
};

export function WorldMap({
  session,
  selectedSlug,
  onSelect,
  disabled = false,
}: WorldMapProps) {
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const origin = session ? getMarketBySlug(session.originSlug) : null;
  const destinations = session
    ? session.destinationSlugs
        .map((slug) => getMarketBySlug(slug))
        .filter((market): market is NonNullable<typeof market> => Boolean(market))
    : [];
  const dots =
    origin && destinations.length
      ? destinations.map((destination) => ({
          start: {
            lat: origin.lat,
            lng: origin.lng,
            label: origin.label,
          },
          end: {
            lat: destination.lat,
            lng: destination.lng,
            label: destination.label,
          },
        }))
      : [];
  const highlightedSlug = hoveredSlug;
  const progressEntries = session?.marketProgress ?? [];
  const originBestObservation = session?.originObservations?.[0] ?? null;
  const resultEntries = session
    ? [
        {
          slug: session.originSlug,
          city: origin?.city ?? session.originSlug,
          unitGap: null,
          detail: originBestObservation
            ? `Best local ${formatCurrency(originBestObservation.normalizedPriceSGD)}`
            : `${session.originObservations.length} sources`,
          breakEvenLabel: "Origin market",
          isOrigin: true,
        },
        ...session.results.map((result) => {
          const market = getMarketBySlug(result.destinationSlug);
          const unitGap =
            result.localReferencePriceSGD !== null &&
            result.overseasBestPriceSGD !== null
              ? result.localReferencePriceSGD - result.overseasBestPriceSGD
              : null;
          return {
            slug: result.destinationSlug,
            city: market?.city ?? result.destinationSlug,
            unitGap,
            detail: `Unit gap: ${formatCurrency(unitGap)}`,
            breakEvenLabel:
              result.breakEvenQuantity === null
                ? "No break-even"
                : `${result.breakEvenQuantity} tins to break even`,
            isOrigin: false,
          };
        }),
      ]
    : [];

  function renderStatusPill(status: "idle" | "loading" | "ready" | "error") {
    return (
      <span
        className={`inline-flex min-w-[78px] items-center justify-center rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.24em] ${
          status === "loading"
            ? "animate-pulse border border-primary/30 bg-primary/12 text-primary"
            : status === "ready"
              ? "border border-primary/20 bg-primary/10 text-primary"
              : status === "error"
                ? "border border-destructive/20 bg-destructive/10 text-destructive"
                : "border border-border/70 bg-background/85 text-muted-foreground"
        }`}
      >
        {status === "loading"
          ? "Running"
          : status === "ready"
            ? "Ready"
            : status === "error"
              ? "Error"
              : "Base"}
      </span>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 rounded-[2rem] border border-border/70 bg-card/85 p-4 shadow-[0_24px_80px_rgba(82,104,86,0.16)]">
      <div className="flex items-center justify-between gap-4">
        <Badge
          variant="outline"
          className="rounded-full border-primary/30 bg-primary/8 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.32em] text-primary"
        >
          {disabled
            ? session?.summary ?? "Refreshing caches"
            : session
              ? "Interactive"
              : "Awaiting run"}
        </Badge>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-[1.75rem] border border-border/60 bg-[radial-gradient(circle_at_top,_rgba(245,239,220,0.9),_rgba(231,240,227,0.7)_38%,_rgba(212,227,215,0.42)_100%)] px-4 py-4">
        {session ? (
          <div className="relative aspect-[2/1] w-full max-w-[1080px]">
            <AceternityWorldMap
              dots={dots}
              lineColor="#7ba387"
              className="h-full w-full"
            />
            <div className="pointer-events-none absolute inset-0">
              {destinations.map((destination) => {
                if (highlightedSlug !== destination.slug) {
                  return null;
                }

                const point = projectPoint(destination.lat, destination.lng);
                const result =
                  session.results.find(
                    (entry) => entry.destinationSlug === destination.slug,
                  ) ?? null;
                return (
                  <div
                    key={destination.slug}
                    className="absolute rounded-full border border-primary/40 bg-primary px-3 py-2 text-left text-primary-foreground shadow-sm"
                    style={{
                      left: `${point.x}%`,
                      top: `${point.y}%`,
                      transform: "translate(-50%, -125%)",
                    }}
                  >
                    <p className="font-serif text-base leading-none">{destination.city}</p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.24em] opacity-70">
                      {result?.breakEvenQuantity
                        ? `${result.breakEvenQuantity} tins`
                        : "No break-even"}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="max-w-xl rounded-[1.5rem] border border-dashed border-primary/30 bg-background/70 px-8 py-10 text-center">
            <h3 className="font-serif text-3xl text-foreground">Map view unlocks after submit</h3>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              The form owns this panel first. Once a comparison starts, you can switch to the world map tab and inspect routes, break-even points, and supporting evidence.
            </p>
          </div>
        )}

        {disabled ? (
          <div className="absolute inset-0 flex items-center justify-center bg-background/50 backdrop-blur-[2px]">
            <div className="max-w-md rounded-[1.25rem] border border-primary/25 bg-background/90 px-5 py-4 text-center">
              <p className="font-mono text-[11px] uppercase tracking-[0.34em] text-primary">
                Comparison running
              </p>
            </div>
          </div>
        ) : null}
        </div>

        {resultEntries.length ? (
        <ScrollArea className="min-h-0 rounded-[1.75rem] border border-border/60 bg-background/65 p-3">
          <div className="space-y-2 p-2">
          {resultEntries.map((entry) => {
            return (
              <button
                key={entry.slug}
                type="button"
                onClick={() => onSelect(entry.slug)}
                onMouseEnter={() => setHoveredSlug(entry.isOrigin ? null : entry.slug)}
                onMouseLeave={() => setHoveredSlug((current) =>
                  current === entry.slug ? null : current,
                )}
                onFocus={() => setHoveredSlug(entry.isOrigin ? null : entry.slug)}
                onBlur={() => setHoveredSlug((current) =>
                  current === entry.slug ? null : current,
                )}
                className={`w-full rounded-[1rem] border px-3 py-2.5 text-left transition ${
                  selectedSlug === entry.slug
                    ? "border-primary/35 bg-primary/10"
                    : "border-border/60 bg-background/60 hover:border-primary/25"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="font-serif text-lg leading-none text-foreground">
                    {entry.city}
                  </p>
                  {entry.isOrigin ? (
                    <span className="rounded-full border border-border/70 bg-background/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      Origin
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 font-mono text-[11px] tracking-[0.02em] text-muted-foreground">
                  {entry.detail}
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.24em] text-primary">
                  {entry.breakEvenLabel}
                </p>
              </button>
            );
          })}
          </div>
        </ScrollArea>
      ) : progressEntries.length ? (
        <ScrollArea className="min-h-0 rounded-[1.75rem] border border-border/60 bg-background/65 p-3">
          <div className="space-y-2 pr-2">
          {progressEntries.map((entry) => (
            <div
              key={entry.marketSlug}
              className="rounded-[1rem] border border-border/60 bg-background/60 px-3 py-2.5 text-left"
            >
              <p className="font-serif text-lg leading-none text-foreground">
                {getMarketBySlug(entry.marketSlug)?.city ?? entry.marketSlug}
              </p>
              <div className="mt-2 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Stores</span>
                  {renderStatusPill(entry.productStatus)}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Flights</span>
                  {renderStatusPill(entry.flightStatus)}
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{entry.stage}</p>
            </div>
          ))}
          </div>
        </ScrollArea>
      ) : null}
      </div>
    </div>
  );
}
