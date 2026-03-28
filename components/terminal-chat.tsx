"use client";

import { useState, useTransition } from "react";

import type { ChatMessage, ComparisonSession } from "@/core/contracts";
import { formatTimestamp } from "@/core/format";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

type TerminalChatProps = {
  session: ComparisonSession | null;
  onSend: (message: string) => Promise<void>;
};

function MessageRow({ message }: { message: ChatMessage }) {
  return (
    <div className="border-b border-border/60 py-4 font-mono text-sm text-foreground/85 last:border-b-0">
      <div className="mb-2 flex items-center justify-between gap-3 text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
        <span>{message.role}</span>
        <span>{formatTimestamp(message.createdAt)}</span>
      </div>
      <p className="whitespace-pre-wrap break-words leading-6 text-foreground">
        {message.content}
      </p>
      {message.citations?.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {message.citations.map((citation) => (
            <a
              key={`${message.id}-${citation.href}`}
              href={citation.href}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-border/70 bg-card px-3 py-1 text-[11px] uppercase tracking-[0.24em] text-primary"
            >
              {citation.label}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function TerminalChat({ session, onSend }: TerminalChatProps) {
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  return (
    <section className="flex h-full min-h-0 flex-col rounded-[2rem] border border-border/70 bg-card/85 p-5 shadow-[0_20px_70px_rgba(82,104,86,0.12)]">
      <ScrollArea className="min-h-0 flex-1 rounded-[1.5rem] border border-border/60 bg-background/70 px-4">
        {session?.messages.length ? (
          <div className="pb-2">
            {session.messages.map((chatMessage) => (
              <MessageRow key={chatMessage.id} message={chatMessage} />
            ))}
          </div>
        ) : (
          <div className="flex h-full min-h-[150px] items-center justify-center text-center font-mono text-sm text-muted-foreground">
            Run a comparison to activate the terminal.
          </div>
        )}
      </ScrollArea>

      <form
        className="mt-4 flex gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!message.trim() || !session || isPending) {
            return;
          }

          const nextMessage = message.trim();
          setMessage("");
          startTransition(async () => {
            await onSend(nextMessage);
          });
        }}
      >
        <input
          value={message}
          disabled={!session || isPending}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={
            session
              ? "Ask which route breaks even fastest, where the best store price came from, or why a city leads."
              : "Run a comparison first."
          }
          className="min-h-12 flex-1 rounded-full border border-border/70 bg-background px-5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/40"
        />
        <Button
          type="submit"
          disabled={!session || isPending || !message.trim()}
          className="min-h-12 rounded-full px-6"
        >
          {isPending ? "Thinking..." : "Send"}
        </Button>
      </form>
    </section>
  );
}
