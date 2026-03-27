"use client";

import type { ComparisonSession, Market } from "@/core/contracts";
import { getMarketBySlug } from "@/core/markets";

function projectPoint(lat: number, lng: number) {
  const x = ((lng + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 460;
  return { x, y };
}

function connectionPath(origin: Market, destination: Market) {
  const start = projectPoint(origin.lat, origin.lng);
  const end = projectPoint(destination.lat, destination.lng);
  const curveHeight = Math.max(70, Math.abs(start.x - end.x) * 0.18);
  const controlY = Math.min(start.y, end.y) - curveHeight;
  return `M ${start.x} ${start.y} C ${start.x} ${controlY}, ${end.x} ${controlY}, ${end.x} ${end.y}`;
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
  const origin = session ? getMarketBySlug(session.originSlug) : null;
  const destinations = session
    ? session.destinationSlugs
        .map((slug) => getMarketBySlug(slug))
        .filter((market): market is Market => Boolean(market))
    : [];

  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[#092b27]/70 p-6 shadow-[0_30px_120px_rgba(1,20,19,0.35)] backdrop-blur">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-emerald-100/60">
            Global comparison surface
          </p>
          <h2 className="font-serif text-3xl text-[#f5efdf]">
            Matcha price and flight drag map
          </h2>
        </div>
        <div className="text-right font-mono text-xs text-emerald-100/70">
          <p>{disabled ? "Scraping in progress" : "Interactive mode"}</p>
          <p>{session ? `${session.destinationSlugs.length} destinations selected` : "No active session yet"}</p>
        </div>
      </div>

      <div className="relative min-h-[420px] overflow-hidden rounded-[1.5rem] border border-white/10 bg-[radial-gradient(circle_at_top,_rgba(248,235,207,0.09),_transparent_42%),linear-gradient(180deg,_rgba(11,39,35,0.8),_rgba(3,17,15,0.95))]">
        <svg
          viewBox="0 0 1000 460"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="connection" x1="0%" x2="100%" y1="0%" y2="0%">
              <stop offset="0%" stopColor="rgba(241, 223, 182, 0.15)" />
              <stop offset="50%" stopColor="rgba(183, 241, 219, 0.72)" />
              <stop offset="100%" stopColor="rgba(241, 223, 182, 0.15)" />
            </linearGradient>
          </defs>
          <rect width="1000" height="460" fill="transparent" />
          <path
            d="M60 130C130 80 250 70 340 106C420 138 466 150 570 135C650 123 720 72 826 90C878 98 930 120 966 160L972 320C914 354 846 370 742 360C642 351 560 302 469 298C366 292 320 350 216 338C136 328 80 276 34 248L60 130Z"
            fill="rgba(168, 203, 178, 0.08)"
            stroke="rgba(250, 239, 220, 0.08)"
          />
          <path
            d="M86 124C160 126 220 142 282 168C326 186 374 196 420 198C494 202 554 176 628 168C700 160 794 170 846 206C886 232 916 272 930 316"
            fill="none"
            stroke="rgba(250,239,220,0.08)"
            strokeDasharray="6 10"
            strokeLinecap="round"
          />
          <path
            d="M70 250C124 286 172 312 242 324C314 336 370 312 438 302C534 286 616 316 694 336C786 360 874 352 950 322"
            fill="none"
            stroke="rgba(250,239,220,0.06)"
            strokeDasharray="6 12"
          />
          {origin &&
            destinations.map((destination) => (
              <path
                key={`${origin.slug}-${destination.slug}`}
                d={connectionPath(origin, destination)}
                fill="none"
                stroke="url(#connection)"
                strokeWidth={destination.slug === selectedSlug ? 4 : 2}
                strokeLinecap="round"
              />
            ))}
          {origin && (
            <g>
              <circle
                cx={projectPoint(origin.lat, origin.lng).x}
                cy={projectPoint(origin.lat, origin.lng).y}
                r="10"
                fill="#f4e4b8"
              />
              <circle
                cx={projectPoint(origin.lat, origin.lng).x}
                cy={projectPoint(origin.lat, origin.lng).y}
                r="20"
                fill="rgba(244, 228, 184, 0.16)"
              />
            </g>
          )}
          {destinations.map((destination) => {
            const point = projectPoint(destination.lat, destination.lng);
            const active = destination.slug === selectedSlug;
            return (
              <g key={destination.slug}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={active ? 9 : 7}
                  fill={active ? "#b7f1db" : "#d8fbef"}
                />
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={active ? 24 : 18}
                  fill={active ? "rgba(183, 241, 219, 0.16)" : "rgba(216, 251, 239, 0.08)"}
                />
              </g>
            );
          })}
        </svg>

        <div className="relative z-10 grid gap-3 p-6 text-sm text-[#eef4ea] sm:grid-cols-2 lg:grid-cols-4">
          {session ? (
            session.destinationSlugs.map((slug) => {
              const market = getMarketBySlug(slug);
              const result =
                session.results.find((entry) => entry.destinationSlug === slug) ?? null;
              if (!market || !result) {
                return null;
              }

              return (
                <button
                  key={slug}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect(slug)}
                  className={`rounded-[1.25rem] border px-4 py-3 text-left transition ${
                    selectedSlug === slug
                      ? "border-[#c9f3e0] bg-white/12"
                      : "border-white/10 bg-white/5 hover:border-white/30"
                  } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <p className="font-serif text-xl">{market.city}</p>
                  <p className="font-mono text-xs uppercase tracking-[0.3em] text-emerald-50/60">
                    {market.country}
                  </p>
                  <div className="mt-4 font-mono text-xs text-emerald-50/80">
                    <p>Profit: {result.profitSGD === null ? "Unavailable" : `SGD ${result.profitSGD.toFixed(2)}`}</p>
                    <p>Confidence: {result.confidence}</p>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="max-w-xl rounded-[1.25rem] border border-white/10 bg-white/5 p-5 text-[#f5efdf]">
              Pick an origin, choose destinations, and run a comparison to light up the map.
            </div>
          )}
        </div>

        {disabled && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#03100f]/72 backdrop-blur-sm">
            <div className="rounded-full border border-[#f4e4b8]/25 px-5 py-3 font-mono text-sm uppercase tracking-[0.35em] text-[#f4e4b8]">
              Crunching markets
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
