import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";

import type {
  ComparisonSession,
  ProductObservation,
  SubmitComparisonInput,
} from "@/core/contracts";

function getConvexUrl() {
  return process.env.NEXT_PUBLIC_CONVEX_URL ?? process.env.CONVEX_URL ?? null;
}

export function hasConvexDeployment() {
  return Boolean(getConvexUrl());
}

function getClient() {
  const url = getConvexUrl();
  if (!url) {
    throw new Error("Missing Convex URL.");
  }

  return new ConvexHttpClient(url);
}

const submitComparisonRef = makeFunctionReference<
  "action",
  SubmitComparisonInput,
  ComparisonSession
>("comparisonActions:beginComparison");

const getComparisonSessionRef = makeFunctionReference<
  "query",
  { sessionId: string },
  ComparisonSession | null
>("comparison:getComparisonSession");

const sendChatMessageRef = makeFunctionReference<
  "action",
  { sessionId: string; message: string },
  ComparisonSession
>("comparisonActions:sendChatMessage");

const getValidProductObservationsRef = makeFunctionReference<
  "query",
  { marketSlug: string; productCategory: string },
  ProductObservation[]
>("comparison:getValidProductObservations");

const upsertProductObservationsRef = makeFunctionReference<
  "mutation",
  {
    marketSlug: string;
    productCategory: string;
    observations: ProductObservation[];
  },
  ProductObservation[]
>("comparison:upsertProductObservations");

export async function submitComparisonToConvex(input: SubmitComparisonInput) {
  return getClient().action(submitComparisonRef, input);
}

export async function getComparisonSessionFromConvex(sessionId: string) {
  return getClient().query(getComparisonSessionRef, { sessionId });
}

export async function sendChatMessageToConvex(
  sessionId: string,
  message: string,
) {
  return getClient().action(sendChatMessageRef, { sessionId, message });
}

export async function getStoredProductObservations(
  marketSlug: string,
  productCategory: string,
) {
  return getClient().query(getValidProductObservationsRef, {
    marketSlug,
    productCategory,
  });
}

export async function saveProductObservationsToConvex(
  marketSlug: string,
  productCategory: string,
  observations: ProductObservation[],
) {
  return getClient().mutation(upsertProductObservationsRef, {
    marketSlug,
    productCategory,
    observations,
  });
}
