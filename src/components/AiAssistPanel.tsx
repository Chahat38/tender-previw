import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { AnalysisRunState, ChatMessage } from "../shared/types.js";

interface AiAssistPanelProps {
  opportunityId: number;
  hasDocuments: boolean;
}

function formatExpiryCountdown(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const mins = Math.ceil(diffMs / 60000);
  return `Expires in ${mins}m`;
}

export const AiAssistPanel: React.FC<AiAssistPanelProps> = ({
  opportunityId,
  hasDocuments,
}) => {
  const [runState, setRunState] = useState<AnalysisRunState | null>(null);
  const [loadingStart, setLoadingStart] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [useGeminiChat, setUseGeminiChat] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  const fetchStatus = async (): Promise<AnalysisRunState | null> => {
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/analysis/run`);
      if (!res.ok) return null;
      const data = (await res.json()) as AnalysisRunState;
      setRunState(data);
      return data;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    setMessages([]);
    setChatError(null);
    void fetchStatus();
  }, [opportunityId]);

  useEffect(() => {
    if (!runState) return;
    if (runState.status !== "queued" && runState.status !== "running") return;

    const timer = window.setInterval(() => {
      void fetchStatus();
    }, 150);
    return () => window.clearInterval(timer);
  }, [runState?.status, opportunityId]);

  const handleStartAnalysis = async () => {
    setLoadingStart(true);
    setCancelling(false);
    setChatError(null);
    try {
      await fetch(`/api/opportunities/${opportunityId}/analysis`, { method: "POST" });
      await fetchStatus();
    } finally {
      setLoadingStart(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await fetch(`/api/opportunities/${opportunityId}/analysis/cancel`, { method: "POST" });
      await fetchStatus();
    } finally {
      setCancelling(false);
    }
  };

  const handleCleanup = async () => {
    await fetch(`/api/opportunities/${opportunityId}/analysis/cleanup`, { method: "POST" });
    setMessages([]);
    setChatError(null);
    await fetchStatus();
  };

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || chatLoading) return;
    setChatError(null);
    if (!promptText) setQuestion("");

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
      citations: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);

    try {
      if (!runState?.session_id) {
        await fetch(`/api/opportunities/${opportunityId}/analysis`, { method: "POST" });
        await fetchStatus();
      }

      const res = await fetch(`/api/opportunities/${opportunityId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, useGemini: useGeminiChat }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChatError(
          data.message || data.error || "Unable to answer from the current temporary session."
        );
        if (res.status === 410) {
          void fetchStatus();
        }
        return;
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        citations: data.citations ?? [],
        refused: Boolean(data.refused),
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (data.session_expires_at && runState) {
        setRunState({ ...runState, session_expires_at: data.session_expires_at });
      }
    } catch {
      setChatError("Network error while querying the research session.");
    } finally {
      setChatLoading(false);
    }
  };

  const isRunning = runState?.status === "queued" || runState?.status === "running";
  const isReady = runState?.status === "ready";
  const expiryText = formatExpiryCountdown(runState?.session_expires_at ?? null);

  return (
    <aside className="rounded-xl border border-slate-200 bg-white">
      {/* Header */}
      <div className="border-b border-slate-200 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950">
              Analyze Tender & Assistant
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {runState?.session_id
                ? `Active session · ${expiryText ?? "Ready"}`
                : "Analyze attached PDFs or chat directly with this tender"}
            </p>
          </div>
          {runState?.session_id && (
            <button
              type="button"
              onClick={handleCleanup}
              title="Clear temporary research session"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-700 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Action Controls */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {!isRunning ? (
            <button
              type="button"
              onClick={handleStartAnalysis}
              disabled={loadingStart}
              className="min-h-[40px] flex-1 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              {loadingStart
                ? "Starting..."
                : isReady
                  ? "Re-run Document Research"
                  : "Analyze Tender"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCancel}
              disabled={cancelling}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 whitespace-nowrap"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cancelling ? "Cancelling..." : "Cancel Research"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="space-y-4 p-5">
        {!runState || runState.status === "idle" ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-600">
            {hasDocuments
              ? "Click Analyze Tender to load attached documents into an isolated 60-minute research session, verify key terms against source pages, and ask questions with exact page citations."
              : "No downloadable files are attached to this portal listing. Running analysis will inspect available notice metadata and report document gaps honestly."}
          </div>
        ) : null}

        {runState?.status === "cancelled" && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            Research run cancelled. Any partial temporary files were discarded.
          </div>
        )}

        {runState?.status === "failed" && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
            <div className="font-semibold">Research failed</div>
            <p className="mt-1">{runState.research.errors[0] || "Upstream extraction error."}</p>
          </div>
        )}

        {/* Live Research Progress */}
        {(isRunning || isReady) && runState && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-800">
              <span className="inline-flex items-center gap-1.5">
                {isRunning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                )}
                <span>{runState.stage}</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {runState.provider_mode === "gemini" ? "Gemini" : "Rule Engine"}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600 tabular-nums">
              <div>
                <div className="text-slate-400">Pages</div>
                <div className="font-mono font-semibold text-slate-900">
                  {runState.research.pages_discovered}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Docs</div>
                <div className="font-mono font-semibold text-slate-900">
                  {runState.research.documents_processed}/{runState.research.documents_discovered}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Tool calls</div>
                <div className="font-mono font-semibold text-slate-900">
                  {runState.research.tool_calls}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Warnings & Duplicate Notes */}
        {runState && (runState.research.warnings.length > 0 || runState.notes.length > 0) && (
          <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            {runState.research.warnings.map((w, idx) => (
              <div key={`w-${idx}`} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>{w}</span>
              </div>
            ))}
            {runState.notes.map((n, idx) => (
              <div key={`n-${idx}`} className="text-amber-800">
                {n}
              </div>
            ))}
          </div>
        )}

        {/* Verified Summary & Findings */}
        {(isReady || isRunning) && runState && (runState.summary || runState.fields.length > 0) && (
          <div className="space-y-3">
            {runState.summary && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Verified Summary</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{runState.summary}</p>
              </div>
            )}

            {runState.fields.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {runState.fields.slice(0, 5).map((f) => (
                  <div key={f.key} className="px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-600">{f.label}</span>
                      <span
                        className={`text-[11px] font-medium ${
                          f.status === "verified"
                            ? "text-emerald-700"
                            : f.status === "unverified_conflict"
                              ? "text-amber-700"
                              : "text-slate-400"
                        }`}
                      >
                        {f.status === "verified"
                          ? "Verified"
                          : f.status === "unverified_conflict"
                            ? "Unverified"
                            : "Not found"}
                      </span>
                    </div>
                    <div className="mt-0.5 font-medium text-slate-900">{f.value}</div>
                    {f.citation && (
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {f.citation.documentName} · Page {f.citation.pageNumber}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Citation-Grounded Chatbot Assistant */}
        <div className="border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">Tender Chatbot Assistant</h3>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setUseGeminiChat(false)}
                className={`rounded px-2 py-0.5 font-medium transition-colors ${
                  !useGeminiChat ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Instant Clauses
              </button>
              <button
                type="button"
                onClick={() => setUseGeminiChat(true)}
                className={`rounded px-2 py-0.5 font-medium transition-colors ${
                  useGeminiChat ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Gemini AI
              </button>
            </div>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Click a quick prompt or type any custom question in English or Roman Urdu.
          </p>

          {/* Quick question buttons (always visible) */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[
              "Summarize this tender",
              "What is the bid security?",
              "Who is eligible to bid?",
              "How are bids submitted?",
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={chatLoading}
                onClick={() => void handleAsk(prompt)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Message Thread */}
          {messages.length > 0 && (
            <div className="mt-3 max-h-72 space-y-3 overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-3 text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "bg-slate-900 text-white"
                      : msg.refused
                        ? "border border-amber-200 bg-amber-50/70 text-amber-950"
                        : "border border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.citations.length > 0 && (
                    <div className="mt-2 space-y-1 border-t border-slate-200/80 pt-2 text-[11px] text-slate-600">
                      {msg.citations.slice(0, 2).map((cit, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-1">
                          {cit.sourceUrl ? (
                            <a
                              href={cit.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline"
                            >
                              <span>
                                {cit.documentName} · Page {cit.pageNumber}
                              </span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="font-semibold text-slate-800">
                              {cit.documentName} · Page {cit.pageNumber}
                            </span>
                          )}{" "}
                          <span className="text-slate-500">({cit.section})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}

            {chatError && (
              <div className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {chatError}
              </div>
            )}

            <form
              className="mt-3 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk();
              }}
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask any custom question (English or Roman Urdu)..."
                aria-label="Ask a question about this tender's documents"
                className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatLoading || !question.trim()}
                aria-label="Send question"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-40 shrink-0"
              >
                {chatLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>
        </div>
      </div>
    </aside>
  );
};
