export type ProductCategory = "matcha";

export type SessionPhase = "idle" | "loading" | "partial" | "ready" | "error";

export type BranchStatus = "idle" | "loading" | "ready" | "error";

export type MessageRole = "user" | "assistant" | "system";

export type Market = {
  slug: string;
  city: string;
  country: string;
  label: string;
  lat: number;
  lng: number;
  region: string;
};

export type ProductObservation = {
  id: string;
  productCategory: ProductCategory;
  productName: string;
  brand: string;
  country: string;
  city: string;
  sourceStoreName: string;
  sourceUrl: string;
  sourceDomain: string;
  productOriginCountry: string;
  rawPrice: number;
  rawCurrency: string;
  packSizeValue: number;
  packSizeUnit: string;
  normalizedUnit: string;
  normalizedQuantity: number;
  normalizedPriceSGD: number;
  scrapedAt: string;
  validUntil: string;
  status: "fresh" | "stale" | "error";
};

export type FlightQuote = {
  id: string;
  originMarketSlug: string;
  destinationMarketSlug: string;
  travelMonth: string;
  tripType: "return";
  bestPrice: number;
  currency: string;
  normalizedPriceSGD: number;
  sourceSite: "Skyscanner" | "Trip.com";
  sourceUrl: string;
  searchedAt: string;
  expiresAt: string;
  status: "fresh" | "stale" | "error";
};

export type Citation = {
  label: string;
  href: string;
};

export type ChatMessage = {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  citations?: Citation[];
};

export type MarketProgress = {
  marketSlug: string;
  label: string;
  productStatus: BranchStatus;
  flightStatus: BranchStatus;
  stage: string;
  sourceCount: number;
  completedSources: number;
  error?: string;
};

export type ComparisonResult = {
  destinationSlug: string;
  localReferencePriceSGD: number | null;
  overseasBestPriceSGD: number | null;
  travelCostSGD: number | null;
  profitSGD: number | null;
  breakEvenQuantity: number | null;
  profitable: boolean;
  confidence: "high" | "medium" | "low";
  coverageNotes: string[];
  productObservations: ProductObservation[];
  bestFlightQuote: FlightQuote | null;
};

export type ComparisonSession = {
  id: string;
  originSlug: string;
  destinationSlugs: string[];
  quantity: number;
  travelMonth: string;
  productCategory: ProductCategory;
  status: SessionPhase;
  productStatus: BranchStatus;
  flightStatus: BranchStatus;
  summary: string;
  createdAt: string;
  updatedAt: string;
  originObservations: ProductObservation[];
  results: ComparisonResult[];
  messages: ChatMessage[];
  notices: string[];
  marketProgress: MarketProgress[];
};

export type SubmitComparisonInput = {
  originSlug: string;
  destinationSlugs: string[];
  quantity: number;
  travelMonth: string;
  productCategory: ProductCategory;
};

export type ChatRequest = {
  sessionId: string;
  message: string;
};
