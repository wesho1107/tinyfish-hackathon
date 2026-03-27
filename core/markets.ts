import type { Market } from "@/core/contracts";

export const MARKETS: Market[] = [
  {
    slug: "singapore-singapore",
    city: "Singapore",
    country: "Singapore",
    label: "Singapore, Singapore",
    lat: 1.3521,
    lng: 103.8198,
    region: "Southeast Asia",
  },
  {
    slug: "kyoto-japan",
    city: "Kyoto",
    country: "Japan",
    label: "Kyoto, Japan",
    lat: 35.0116,
    lng: 135.7681,
    region: "East Asia",
  },
  {
    slug: "tokyo-japan",
    city: "Tokyo",
    country: "Japan",
    label: "Tokyo, Japan",
    lat: 35.6764,
    lng: 139.65,
    region: "East Asia",
  },
  {
    slug: "seoul-south-korea",
    city: "Seoul",
    country: "South Korea",
    label: "Seoul, South Korea",
    lat: 37.5665,
    lng: 126.978,
    region: "East Asia",
  },
  {
    slug: "taipei-taiwan",
    city: "Taipei",
    country: "Taiwan",
    label: "Taipei, Taiwan",
    lat: 25.033,
    lng: 121.5654,
    region: "East Asia",
  },
  {
    slug: "london-united-kingdom",
    city: "London",
    country: "United Kingdom",
    label: "London, United Kingdom",
    lat: 51.5072,
    lng: -0.1276,
    region: "Europe",
  },
  {
    slug: "paris-france",
    city: "Paris",
    country: "France",
    label: "Paris, France",
    lat: 48.8566,
    lng: 2.3522,
    region: "Europe",
  },
  {
    slug: "new-york-united-states",
    city: "New York",
    country: "United States",
    label: "New York, United States",
    lat: 40.7128,
    lng: -74.006,
    region: "North America",
  },
];

export function getMarketBySlug(slug: string) {
  return MARKETS.find((market) => market.slug === slug) ?? null;
}
