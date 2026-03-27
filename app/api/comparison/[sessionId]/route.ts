import { NextResponse } from "next/server";

import {
  getComparisonSessionFromConvex,
  hasConvexDeployment,
} from "@/lib/convex-client";
import { getDemoSession } from "@/lib/demo-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;

  try {
    const session = hasConvexDeployment()
      ? await getComparisonSessionFromConvex(sessionId)
      : getDemoSession(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    return NextResponse.json(session);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to read session.",
      },
      { status: 500 },
    );
  }
}
