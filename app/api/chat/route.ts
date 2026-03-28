import { NextResponse } from "next/server";

import type { ChatRequest } from "@/core/contracts";
import { sendLiveChatMessage } from "@/lib/live-session-store";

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
    const session = await sendLiveChatMessage(payload.sessionId, payload.message);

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
