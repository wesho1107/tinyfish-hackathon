"use client";

import { startTransition, useEffect, useState } from "react";

import type { ComparisonSession, SubmitComparisonInput } from "@/core/contracts";
import { formatCurrency } from "@/core/format";
import { MARKETS, getMarketBySlug } from "@/core/markets";
import { DetailsSidebar } from "@/components/details-sidebar";
import { TerminalChat } from "@/components/terminal-chat";
import { WorldMap } from "@/components/world-map";

const DEFAULT_DESTINATIONS = [
  "kyoto-japan",
  "tokyo-japan",
  "seoul-south-korea",
];

function getDefaultTravelMonth() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function Dashboard() {
  const [originSlug, setOriginSlug] = useState("singapore-singapore");
  const [destinationSlugs, setDestinationSlugs] =
    useState<string[]>(DEFAULT_DESTINATIONS);
  const [quantity, setQuantity] = useState(8);
  const [travelMonth, setTravelMonth] = useState(getDefaultTravelMonth);
  const [session, setSession] = useState<ComparisonSession | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(
    DEFAULT_DESTINATIONS[0],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session?.status !== "loading") {
      return undefined;
    }

    const interval = setInterval(async () => {
      const response = await fetch(`/api/comparison/${session.id}`);
      if (!response.ok) {
        return;
      }

      const nextSession = (await response.json()) as ComparisonSession;
      setSession(nextSession);
      if (nextSession.results[0] && !selectedSlug) {
        setSelectedSlug(nextSession.results[0].destinationSlug);
      }
    }, 1250);

    return () => clearInterval(interval);
  }, [selectedSlug, session]);

  const activeResult = selectedSlug
    ? session?.results.find((result) => result.destinationSlug === selectedSlug) ?? null
    : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload: SubmitComparisonInput = {
        originSlug,
        destinationSlugs,
        quantity,
        travelMonth,
        productCategory: "matcha",
      };
      const response = await fetch("/api/comparison", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("Failed to create the comparison session.");
      }

      const nextSession = (await response.json()) as ComparisonSession;
      setSession(nextSession);
      setSelectedSlug(destinationSlugs[0] ?? null);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Something went wrong while starting the comparison.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSendMessage(message: string) {
    if (!session) {
      return;
    }

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sessionId: session.id,
        message,
      }),
    });
    if (!response.ok) {
      return;
    }

    const nextSession = (await response.json()) as ComparisonSession;
    startTransition(() => {
      setSession(nextSession);
    });
  }

  const summaryLeader = [...(session?.results ?? [])]
    .filter((result) => typeof result.profitSGD === "number")
    .sort((left, right) => (right.profitSGD ?? 0) - (left.profitSGD ?? 0))[0];

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#061513] text-[#eff5ed]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(244,228,184,0.14),_transparent_30%),radial-gradient(circle_at_top_right,_rgba(178,241,221,0.12),_transparent_26%),linear-gradient(180deg,_rgba(5,17,15,0.18),_rgba(5,17,15,0.82))]" />
      <main className="relative mx-auto flex min-h-screen max-w-[1600px] flex-col gap-6 px-4 py-6 lg:px-6">
        <section className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
          <div className="rounded-[2rem] border border-white/10 bg-[#0b221f]/80 p-6 backdrop-blur">
            <p className="text-xs uppercase tracking-[0.38em] text-emerald-100/45">
              Matcha Intelligence Console
            </p>
            <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-3xl">
                <h1 className="font-serif text-5xl leading-[0.92] text-[#f7f0dc] sm:text-6xl">
                  Compare global matcha prices against live travel drag.
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-emerald-50/70">
                  One submit fans out into concurrent cache-aware product and flight retrieval, then grounds the summary and chat experience in the evidence that comes back.
                </p>
              </div>
              <div className="grid gap-2 font-mono text-xs uppercase tracking-[0.28em] text-emerald-100/55">
                <span>Convex-backed workflow</span>
                <span>TinyFish scraping layer</span>
                <span>OpenAI reasoning layer</span>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-[2rem] border border-white/10 bg-[#0c2622]/85 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.24)] backdrop-blur"
          >
            <div className="mb-5">
              <p className="font-mono text-xs uppercase tracking-[0.32em] text-emerald-100/50">
                Comparison form
              </p>
              <h2 className="mt-2 font-serif text-3xl text-[#f5efdf]">
                Configure a run
              </h2>
            </div>

            <div className="grid gap-4">
              <label className="grid gap-2 text-sm text-emerald-50/75">
                <span>Origin market</span>
                <select
                  value={originSlug}
                  onChange={(event) => setOriginSlug(event.target.value)}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[#f5efdf] outline-none"
                >
                  {MARKETS.map((market) => (
                    <option key={market.slug} value={market.slug}>
                      {market.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-2 text-sm text-emerald-50/75">
                <span>Travel month</span>
                <input
                  type="month"
                  value={travelMonth}
                  onChange={(event) => setTravelMonth(event.target.value)}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[#f5efdf] outline-none"
                />
              </label>

              <label className="grid gap-2 text-sm text-emerald-50/75">
                <span>Quantity</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={quantity}
                  onChange={(event) => setQuantity(Number(event.target.value))}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[#f5efdf] outline-none"
                />
              </label>

              <fieldset className="grid gap-3">
                <legend className="text-sm text-emerald-50/75">Destination markets</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {MARKETS.filter((market) => market.slug !== originSlug).map((market) => {
                    const checked = destinationSlugs.includes(market.slug);
                    const disabled =
                      !checked && destinationSlugs.length >= 4;
                    return (
                      <label
                        key={market.slug}
                        className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm ${
                          checked
                            ? "border-[#c9f3e0] bg-white/10"
                            : "border-white/10 bg-white/5"
                        } ${disabled ? "opacity-45" : ""}`}
                      >
                        <span>{market.label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={(event) => {
                            setDestinationSlugs((current) =>
                              event.target.checked
                                ? [...current, market.slug]
                                : current.filter((slug) => slug !== market.slug),
                            );
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <button
                type="submit"
                disabled={isSubmitting || destinationSlugs.length === 0}
                className="mt-2 inline-flex min-h-14 items-center justify-center rounded-full bg-[#dfe3b9] px-6 text-sm font-medium text-[#16312d] transition hover:bg-[#f4e4b8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? "Dispatching..." : "Go"}
              </button>

              {error ? (
                <p className="rounded-2xl border border-rose-300/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
                  {error}
                </p>
              ) : null}
            </div>
          </form>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
          <div className="grid gap-6">
            <WorldMap
              session={session}
              selectedSlug={selectedSlug}
              onSelect={setSelectedSlug}
              disabled={session?.status === "loading"}
            />

            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-[1.8rem] border border-white/10 bg-white/5 p-5">
                <p className="font-mono text-xs uppercase tracking-[0.32em] text-emerald-100/50">
                  Best destination
                </p>
                <p className="mt-3 font-serif text-3xl text-[#f5efdf]">
                  {summaryLeader
                    ? getMarketBySlug(summaryLeader.destinationSlug)?.city
                    : "Waiting"}
                </p>
                <p className="mt-2 text-sm text-emerald-50/65">
                  {summaryLeader
                    ? `${formatCurrency(summaryLeader.profitSGD)} at quantity ${quantity}`
                    : "The ranking appears once both branches finish."}
                </p>
              </div>
              <div className="rounded-[1.8rem] border border-white/10 bg-white/5 p-5">
                <p className="font-mono text-xs uppercase tracking-[0.32em] text-emerald-100/50">
                  Product status
                </p>
                <p className="mt-3 font-serif text-3xl text-[#f5efdf]">
                  {session?.productStatus ?? "idle"}
                </p>
                <p className="mt-2 text-sm text-emerald-50/65">
                  Matcha observations use monthly freshness plus on-demand fallback when the chosen market is stale.
                </p>
              </div>
              <div className="rounded-[1.8rem] border border-white/10 bg-white/5 p-5">
                <p className="font-mono text-xs uppercase tracking-[0.32em] text-emerald-100/50">
                  Flight status
                </p>
                <p className="mt-3 font-serif text-3xl text-[#f5efdf]">
                  {session?.flightStatus ?? "idle"}
                </p>
                <p className="mt-2 text-sm text-emerald-50/65">
                  Return fares are reused until the 12-hour cache expires, then re-scraped on submit.
                </p>
              </div>
            </div>

            <TerminalChat session={session} onSend={handleSendMessage} />
          </div>

          <DetailsSidebar session={session} selectedSlug={selectedSlug} />
        </section>

        {activeResult ? (
          <div className="rounded-[1.8rem] border border-white/10 bg-[#0b221f]/75 px-5 py-4 text-sm text-emerald-50/70">
            <span className="font-mono uppercase tracking-[0.28em] text-emerald-100/45">
              Active readout
            </span>{" "}
            {getMarketBySlug(activeResult.destinationSlug)?.label} is currently priced at{" "}
            {formatCurrency(activeResult.overseasBestPriceSGD)} with a travel cost of{" "}
            {formatCurrency(activeResult.travelCostSGD)}.{" "}
            {activeResult.breakEvenQuantity === null
              ? "There is no break-even quantity at the moment."
              : `Break-even starts at ${activeResult.breakEvenQuantity} tins.`}
          </div>
        ) : null}
      </main>
    </div>
  );
}
