# Matcha Intelligence Console

This project implements the Matcha Price Intelligence and Travel Profit Comparator MVP from the PRD. It ships a polished Next.js frontend, Convex backend functions and schema, a TinyFish/OpenAI integration layer, and a demo-mode fallback so the workspace still runs before live credentials are configured.

## What It Includes

- Next.js App Router UI with:
  - world map comparison surface
  - cache-aware comparison form
  - evidence sidebar with source URLs
  - terminal-style grounded chat
- Convex backend scaffold with:
  - `markets`, `productObservations`, `flightQuotes`, `comparisonSessions`, `comparisonResults`, `chatMessages`
  - on-demand comparison orchestration
  - monthly matcha refresh cron
- TinyFish integration hooks for:
  - store discovery and product extraction
  - return-flight scraping from user-triggered workflows
- OpenAI integration hooks for:
  - comparison summaries
  - grounded chat replies
- Demo mode fallback when `CONVEX_URL`, `TINYFISH_API_KEY`, or `OPENAI_API_KEY` are not set

## Getting Started

1. Install dependencies:

```bash
npm install
```

2. Copy environment variables:

```bash
cp .env.example .env.local
```

3. Run the development server:

```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000).

If you do not configure live credentials yet, the app runs in demo mode with deterministic seeded data and simulated cache behavior.

## Environment Variables

- `OPENAI_API_KEY`: enables grounded summaries and chat responses.
- `OPENAI_MODEL`: defaults to `gpt-5.2`.
- `TINYFISH_API_KEY`: enables live TinyFish scraping.
- `TINYFISH_BASE_URL`: defaults to `https://agent.tinyfish.ai`.
- `NEXT_PUBLIC_CONVEX_URL` and `CONVEX_URL`: enable the live Convex-backed API path.

## Backend Notes

- Matcha observations are designed to be refreshed monthly and reused until stale.
- Flight quotes are fetched only when the user presses `Go` and are reused for 12 hours.
- The production build uses `webpack` by default because it completed reliably in this environment, whereas the default Turbopack build stalled.

## Verification

```bash
npm run lint
npm run build
```

## Important Files

- `app/page.tsx`: main workspace entry
- `components/dashboard.tsx`: client-side comparison shell
- `app/api/comparison/*`: Next API routes with Convex or demo-mode fallback
- `convex/schema.ts`: database schema
- `convex/comparison.ts`: Convex queries and mutations
- `convex/comparisonActions.ts`: Node-runtime Convex actions for scraping, orchestration, and chat
- `core/integrations.ts`: TinyFish/OpenAI adapters with fallback behavior

## Next Steps

- Link a real Convex deployment and generate Convex code if you want reactive live queries from the frontend instead of the current HTTP proxy/fallback approach.
- Replace the demo TinyFish payload fallback with production output schemas tailored to your chosen retailer and flight-source prompts.
- Add auth, persistent user history, and route prewarming only after the MVP comparison flow is stable.
