"use client";

import { useState, useTransition } from "react";

import type { ChatMessage, ComparisonSession } from "@/core/contracts";
import { formatTimestamp } from "@/core/format";

type TerminalChatProps = {
  session: ComparisonSession | null;
  onSend: (message: string) => Promise<void>;
};

function MessageRow({ message }: { message: ChatMessage }) {
  return (
    <div className="border-b border-white/6 py-4 font-mono text-sm text-[#d3dbd4]">
      <div className="mb-2 flex items-center justify-between gap-3 text-[11px] uppercase tracking-[0.24em] text-emerald-50/45">
        <span>{message.role}</span>
        <span>{formatTimestamp(message.createdAt)}</span>
      </div>
      <p className="leading-7 text-[#eef5e9]">{message.content}</p>
      {message.citations?.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {message.citations.map((citation) => (
            <a
              key={`${message.id}-${citation.href}`}
              href={citation.href}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/10 px-3 py-1 text-[11px] uppercase tracking-[0.24em] text-emerald-50/65"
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
    <section className="rounded-[2rem] border border-[#143731] bg-[#081816]/90 p-5 shadow-[0_30px_100px_rgba(0,0,0,0.24)]">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.32em] text-emerald-100/50">
            Grounded chat
          </p>
          <h3 className="mt-2 font-serif text-3xl text-[#f5efdf]">
            Ask about the comparison
          </h3>
        </div>
        <p className="max-w-xs text-right text-sm text-emerald-50/60">
          The assistant answers only from the current session&apos;s product observations, flight quotes, and computed profit outputs.
        </p>
      </div>

      <div className="max-h-[360px] overflow-y-auto rounded-[1.5rem] border border-white/8 bg-black/20 px-4">
        {session?.messages.length ? (
          session.messages.map((chatMessage) => (
            <MessageRow key={chatMessage.id} message={chatMessage} />
          ))
        ) : (
          <div className="py-12 text-center font-mono text-sm text-emerald-50/50">
            Run a comparison to activate the terminal.
          </div>
        )}
      </div>

      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row"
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
              ? "Ask which destination is best, where the margin disappears, or why a city ranks where it does."
              : "Run a comparison first."
          }
          className="min-h-14 flex-1 rounded-full border border-white/10 bg-white/5 px-5 text-sm text-[#f5efdf] outline-none placeholder:text-emerald-50/35 focus:border-[#b7f1db]"
        />
        <button
          type="submit"
          disabled={!session || isPending || !message.trim()}
          className="inline-flex min-h-14 items-center justify-center rounded-full bg-[#dfe3b9] px-6 text-sm font-medium text-[#16312d] transition hover:bg-[#f4e4b8] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Thinking..." : "Send"}
        </button>
      </form>
    </section>
  );
}
