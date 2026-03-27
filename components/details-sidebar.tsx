"use client";

import type { ComparisonSession } from "@/core/contracts";
import { formatCurrency, formatTimestamp } from "@/core/format";
import { getMarketBySlug } from "@/core/markets";

type DetailsSidebarProps = {
  session: ComparisonSession | null;
  selectedSlug: string | null;
};

export function DetailsSidebar({
  session,
  selectedSlug,
}: DetailsSidebarProps) {
  const result =
    session?.results.find((entry) => entry.destinationSlug === selectedSlug) ?? null;
  const market = selectedSlug ? getMarketBySlug(selectedSlug) : null;

  return (
    <aside className="flex min-h-[560px] flex-col rounded-[2rem] border border-[#143731] bg-[#081f1c]/90 p-5 text-[#eff5ed] shadow-[0_30px_100px_rgba(0,0,0,0.25)]">
      <div className="border-b border-white/10 pb-4">
        <p className="text-xs uppercase tracking-[0.3em] text-emerald-100/50">
          Evidence panel
        </p>
        <h3 className="mt-2 font-serif text-3xl text-[#f5efdf]">
          {market ? market.city : "Destination detail"}
        </h3>
        <p className="mt-2 text-sm text-emerald-50/70">
          Click a destination marker to inspect store URLs, normalized prices, and the current return-fare evidence.
        </p>
      </div>

      {!result || !market ? (
        <div className="flex flex-1 items-center justify-center text-center text-sm text-emerald-50/65">
          No destination selected yet.
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto pt-5">
          <section className="rounded-[1.4rem] border border-white/10 bg-white/5 p-4">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-emerald-100/50">
              Snapshot
            </p>
            <div className="mt-3 space-y-2 text-sm">
              <p>Best overseas price: {formatCurrency(result.overseasBestPriceSGD)}</p>
              <p>Travel cost: {formatCurrency(result.travelCostSGD)}</p>
              <p>Estimated profit: {formatCurrency(result.profitSGD)}</p>
              <p>
                Break-even quantity:{" "}
                {result.breakEvenQuantity === null ? "No break-even" : result.breakEvenQuantity}
              </p>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-emerald-100/50">
                Store sources
              </p>
            </div>
            {result.productObservations.map((observation) => (
              <article
                key={observation.id}
                className="rounded-[1.4rem] border border-white/10 bg-[#0d2b27]/90 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-serif text-xl text-[#f5efdf]">
                      {observation.sourceStoreName}
                    </h4>
                    <p className="text-sm text-emerald-50/65">{observation.productName}</p>
                  </div>
                  <span className="rounded-full border border-white/10 px-3 py-1 font-mono text-xs text-emerald-50/75">
                    {formatCurrency(observation.normalizedPriceSGD)}
                  </span>
                </div>
                <div className="mt-4 space-y-1 text-sm text-emerald-50/80">
                  <p>Origin: {observation.productOriginCountry}</p>
                  <p>
                    Raw price: {observation.rawCurrency} {observation.rawPrice.toFixed(2)} /{" "}
                    {observation.packSizeValue}
                    {observation.packSizeUnit}
                  </p>
                  <p>Updated: {formatTimestamp(observation.scrapedAt)}</p>
                </div>
                <a
                  className="mt-4 inline-flex text-sm text-[#d5fce9] underline decoration-white/20 underline-offset-4"
                  href={observation.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Visit source
                </a>
              </article>
            ))}
          </section>

          {result.bestFlightQuote && (
            <section className="rounded-[1.4rem] border border-white/10 bg-white/5 p-4">
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-emerald-100/50">
                Flight evidence
              </p>
              <div className="mt-3 space-y-2 text-sm text-emerald-50/80">
                <p>Source: {result.bestFlightQuote.sourceSite}</p>
                <p>Return fare: {formatCurrency(result.bestFlightQuote.normalizedPriceSGD)}</p>
                <p>Expires: {formatTimestamp(result.bestFlightQuote.expiresAt)}</p>
              </div>
              <a
                className="mt-4 inline-flex text-sm text-[#d5fce9] underline decoration-white/20 underline-offset-4"
                href={result.bestFlightQuote.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open flight source
              </a>
            </section>
          )}
        </div>
      )}
    </aside>
  );
}
