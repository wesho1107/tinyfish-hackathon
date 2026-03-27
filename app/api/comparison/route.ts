import { NextResponse } from "next/server";

import type { SubmitComparisonInput } from "@/core/contracts";
import { hasConvexDeployment, submitComparisonToConvex } from "@/lib/convex-client";
import { createDemoSession } from "@/lib/demo-store";

export const runtime = "nodejs";

function isValidPayload(payload: Partial<SubmitComparisonInput>): payload is SubmitComparisonInput {
  return Boolean(
    payload.originSlug &&
      payload.travelMonth &&
      payload.productCategory === "matcha" &&
      Array.isArray(payload.destinationSlugs) &&
      payload.destinationSlugs.length > 0 &&
      typeof payload.quantity === "number",
  );
}

export async function POST(request: Request) {
  const payload = (await request.json()) as Partial<SubmitComparisonInput>;
  if (!isValidPayload(payload)) {
    return NextResponse.json(
      { error: "Invalid comparison payload." },
      { status: 400 },
    );
  }

  try {
    const session = hasConvexDeployment()
      ? await submitComparisonToConvex(payload)
      : createDemoSession(payload);
    return NextResponse.json(session);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to create comparison session.",
      },
      { status: 500 },
    );
  }
}
