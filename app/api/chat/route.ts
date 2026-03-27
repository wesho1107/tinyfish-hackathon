import { NextResponse } from "next/server";

import type { ChatRequest } from "@/core/contracts";
import { hasConvexDeployment, sendChatMessageToConvex } from "@/lib/convex-client";
import { sendDemoChatMessage } from "@/lib/demo-store";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const payload = (await request.json()) as Partial<ChatRequest>;

  if (!payload.sessionId || !payload.message) {
    return NextResponse.json(
      { error: "Missing chat payload." },
      { status: 400 },
    );
  }

  try {
    const session = hasConvexDeployment()
      ? await sendChatMessageToConvex(payload.sessionId, payload.message)
      : await sendDemoChatMessage(payload.sessionId, payload.message);

    return NextResponse.json(session);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to send chat message.",
      },
      { status: 500 },
    );
  }
}
