"use client";

import { startTransition, useEffect, useState } from "react";
import {
  Globe2Icon,
  LockIcon,
  PanelRightOpenIcon,
  SearchIcon,
} from "lucide-react";

import type { ComparisonSession, SubmitComparisonInput } from "@/core/contracts";
import { formatCurrency } from "@/core/format";
import { MARKETS, getMarketBySlug } from "@/core/markets";
import { DetailsSidebar } from "@/components/details-sidebar";
import { TerminalChat } from "@/components/terminal-chat";
import { WorldMap } from "@/components/world-map";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const DEFAULT_DESTINATIONS = [
  "kyoto-japan",
  "tokyo-japan",
];

const ANALYSIS_QUANTITY = 1;

function getDefaultTravelMonth() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function Dashboard() {
  const [originSlug, setOriginSlug] = useState("singapore-singapore");
  const [destinationSlugs, setDestinationSlugs] =
    useState<string[]>(DEFAULT_DESTINATIONS);
  const [travelMonth, setTravelMonth] = useState(getDefaultTravelMonth);
  const [session, setSession] = useState<ComparisonSession | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(
    DEFAULT_DESTINATIONS[0],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"form" | "map">("form");
  const [isEvidenceOpen, setIsEvidenceOpen] = useState(false);

  const isSessionPending =
    session?.status === "loading" || session?.status === "partial";

  useEffect(() => {
    if (!isSessionPending || !session) {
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
  }, [isSessionPending, selectedSlug, session]);

  const hasEvidenceSelection = Boolean(session && selectedSlug);
  const breakEvenLeader = [...(session?.results ?? [])]
    .filter(
      (result): result is typeof result & { breakEvenQuantity: number } =>
        typeof result.breakEvenQuantity === "number",
    )
    .sort((left, right) => left.breakEvenQuantity - right.breakEvenQuantity)[0];
  const lowestStickerPrice = [...(session?.results ?? [])]
    .filter(
      (result): result is typeof result & { overseasBestPriceSGD: number } =>
        typeof result.overseasBestPriceSGD === "number",
    )
    .sort(
      (left, right) => left.overseasBestPriceSGD - right.overseasBestPriceSGD,
    )[0];
  const visibleProgress = session?.marketProgress ?? [];

  function renderStatusPill(
    status: "idle" | "loading" | "ready" | "error",
    idleLabel = "Idle",
  ) {
    const label =
      status === "idle"
        ? idleLabel
        : status === "loading"
          ? "Running"
          : status === "ready"
            ? "Ready"
            : "Error";

    return (
      <span
        className={`inline-flex min-w-[74px] items-center justify-center rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.24em] ${
          status === "loading"
            ? "animate-pulse border border-primary/30 bg-primary/12 text-primary"
            : status === "ready"
              ? "border border-primary/20 bg-primary/10 text-primary"
              : status === "error"
                ? "border border-destructive/20 bg-destructive/10 text-destructive"
                : "border border-border/70 bg-background/80 text-muted-foreground"
        }`}
      >
        {label}
      </span>
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload: SubmitComparisonInput = {
        originSlug,
        destinationSlugs,
        quantity: ANALYSIS_QUANTITY,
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
      setActiveTab("map");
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

  function handleSelectDestination(slug: string) {
    setSelectedSlug(slug);
    setIsEvidenceOpen(true);
  }

  return (
    <div className="relative h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(200,219,198,0.58),_transparent_34%),radial-gradient(circle_at_bottom_right,_rgba(243,234,211,0.92),_transparent_36%),linear-gradient(180deg,_rgba(252,248,239,0.96),_rgba(236,243,232,0.92))]" />

      <Sheet open={isEvidenceOpen} onOpenChange={setIsEvidenceOpen}>
        <main className="relative mx-auto flex h-full max-w-[1650px] flex-col gap-4 p-4">
          <section className="flex min-h-0 basis-[68%] flex-col rounded-[2rem] border border-border/70 bg-card/80 p-5 shadow-[0_32px_110px_rgba(107,130,107,0.15)] backdrop-blur">
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as "form" | "map")}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="mb-4 flex items-center justify-between gap-4">
                <TabsList
                  variant="line"
                  className="rounded-full border border-border/70 bg-background/70 p-1"
                >
                  <TabsTrigger
                    value="form"
                    aria-label="Setup"
                    className="size-10 rounded-full text-foreground [&_svg]:text-foreground data-active:bg-primary data-active:text-primary-foreground data-active:after:opacity-0 disabled:opacity-40"
                  >
                    <SearchIcon />
                    <span className="sr-only">Setup</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="map"
                    aria-label="World map"
                    className="size-10 rounded-full text-foreground [&_svg]:text-foreground data-active:bg-primary data-active:text-primary-foreground data-active:after:opacity-0 disabled:border-border/60 disabled:bg-transparent disabled:text-muted-foreground disabled:[&_svg]:text-muted-foreground disabled:opacity-55"
                    disabled={!session}
                  >
                    {session ? <Globe2Icon /> : <LockIcon />}
                    <span className="sr-only">World map</span>
                  </TabsTrigger>
                </TabsList>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    className="rounded-full border-primary/25 bg-background/80 px-4"
                    disabled={!hasEvidenceSelection}
                    onClick={() => setIsEvidenceOpen(true)}
                  >
                    <PanelRightOpenIcon data-icon="inline-start" />
                    Evidence
                  </Button>
                </div>
              </div>

              <TabsContent value="form" className="min-h-0 flex-1 overflow-hidden">
                <div className="grid h-full min-h-0 gap-4 overflow-hidden xl:grid-cols-[360px_minmax(0,1fr)]">
                  <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-2">
                      <div className="flex flex-col justify-between min-w-0 rounded-[1.4rem] border border-border/60 bg-background/72 p-4">
                        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                        Best break-even
                        </p>
                        <p className="mt-2 font-serif text-[2rem] leading-none text-foreground">
                          {breakEvenLeader
                            ? `${breakEvenLeader.breakEvenQuantity} tins`
                            : "-"}
                        </p>
                      </div>
                      <div className="flex flex-col justify-between min-w-0 rounded-[1.4rem] border border-border/60 bg-background/72 p-4">
                        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                        Lowest sticker
                        </p>
                        <p className="mt-2 font-serif text-[2rem] leading-none text-foreground">
                          {lowestStickerPrice
                            ? formatCurrency(lowestStickerPrice.overseasBestPriceSGD)
                            : "-"}
                        </p>
                      </div>
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.4rem] border border-border/60 bg-background/72 p-4">
                      <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-muted-foreground">
                        Route progress
                      </p>
                      {visibleProgress.length ? (
                        <ScrollArea className="mt-3 min-h-0 flex-1 pr-1">
                          <div className="space-y-2">
                            {visibleProgress.map((entry) => (
                              <div
                                key={entry.marketSlug}
                                className="rounded-xl border border-border/60 bg-background/70 px-3 py-2"
                              >
                                <div className="flex items-center justify-between gap-3 text-sm">
                                  <span className="font-medium text-foreground">
                                    {entry.label}
                                  </span>
                                </div>
                                <div className="mt-2 space-y-1.5 text-xs">
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground">Stores</span>
                                    {renderStatusPill(entry.productStatus)}
                                  </div>
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-muted-foreground">Flights</span>
                                    {renderStatusPill(
                                      entry.flightStatus,
                                      entry.marketSlug === originSlug ? "Base" : "Idle",
                                    )}
                                  </div>
                                </div>
                                <p className="mt-2 text-xs text-muted-foreground">
                                  {entry.stage}
                                </p>
                              </div>
                            ))}
                          </div>
                        </ScrollArea>
                      ) : (
                        <>
                          <p className="mt-2 font-serif text-3xl text-foreground">
                            {session
                              ? isSessionPending
                                ? "-"
                                : session.status === "error"
                                  ? "Error"
                                  : "-"
                              : "-"}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <form
                    onSubmit={handleSubmit}
                    className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[1.75rem] border border-border/60 bg-background/78 p-5 xl:col-span-1"
                  >
                    <div className="grid min-h-0 gap-4 overflow-y-auto pr-1">
                      <label className="grid gap-2 text-sm text-muted-foreground">
                        <span>Origin market</span>
                        <select
                          value={originSlug}
                          onChange={(event) => setOriginSlug(event.target.value)}
                          className="rounded-[1rem] border border-border/70 bg-card px-4 py-3 text-foreground outline-none"
                        >
                          {MARKETS.map((market) => (
                            <option key={market.slug} value={market.slug}>
                              {market.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="grid gap-2 text-sm text-muted-foreground md:max-w-xs">
                        <span>Travel month</span>
                        <input
                          type="month"
                          value={travelMonth}
                          onChange={(event) => setTravelMonth(event.target.value)}
                          className="rounded-[1rem] border border-border/70 bg-card px-4 py-3 text-foreground outline-none"
                        />
                      </label>

                      <fieldset className="grid gap-3">
                        <legend className="text-sm text-muted-foreground">
                          Destination markets
                        </legend>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {MARKETS.filter((market) => market.slug !== originSlug).map(
                            (market) => {
                              const checked = destinationSlugs.includes(market.slug);
                              const disabled = !checked && destinationSlugs.length >= 2;
                              return (
                                <label
                                  key={market.slug}
                                  className={`flex items-center justify-between rounded-[1rem] border px-4 py-3 text-sm ${
                                    checked
                                      ? "border-primary/30 bg-primary/10"
                                      : "border-border/70 bg-card"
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
                            },
                          )}
                        </div>
                      </fieldset>

                      <div className="rounded-[1rem] border border-border/70 bg-card px-4 py-3 text-sm text-muted-foreground">
                        Break-even quantity is computed from the normalized price gap and the cheapest return fare. Choose the route and the app will tell you the threshold.
                      </div>

                      {session ? (
                        <div className="rounded-[1rem] border border-primary/20 bg-primary/8 px-4 py-3 text-sm text-foreground">
                          <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-primary">
                            Workflow
                          </p>
                          <p className="mt-2">{session.summary}</p>
                        </div>
                      ) : null}

                      <Button
                        type="submit"
                        disabled={isSubmitting || destinationSlugs.length === 0}
                        className="mt-2 min-h-12 rounded-full"
                      >
                        {isSubmitting
                          ? "Dispatching comparison..."
                          : isSessionPending
                            ? "Comparison running..."
                            : "Go"}
                      </Button>

                      {error ? (
                        <p className="rounded-[1rem] border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                          {error}
                        </p>
                      ) : null}
                    </div>
                  </form>
                </div>
              </TabsContent>

              <TabsContent value="map" className="min-h-0 flex-1">
                <WorldMap
                  session={session}
                  selectedSlug={selectedSlug}
                  onSelect={handleSelectDestination}
                  disabled={isSessionPending}
                />
              </TabsContent>
            </Tabs>
          </section>

          <section className="min-h-0 basis-[32%]">
            <TerminalChat session={session} onSend={handleSendMessage} />
          </section>
        </main>

        <SheetContent
          side="right"
          className="w-[420px] max-w-[92vw] border-l border-border bg-background p-0 sm:max-w-[460px]"
          showCloseButton
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Evidence panel</SheetTitle>
            <SheetDescription>
              Store sources and flight evidence for the selected destination.
            </SheetDescription>
          </SheetHeader>
          <DetailsSidebar session={session} selectedSlug={selectedSlug} />
        </SheetContent>
      </Sheet>
    </div>
  );
}
