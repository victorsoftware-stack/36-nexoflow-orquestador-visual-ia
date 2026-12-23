"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import {
  CheckCircle2,
  XCircle,
  SkipForward,
  Clock,
  Coins,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { NodeExecutionTrace } from "@/engine/types";

interface RunInspectorPanelProps {
  traces: NodeExecutionTrace[];
  runStatus: "IDLE" | "RUNNING" | "COMPLETED" | "FAILED";
  durationMs: number;
  totalTokens: number;
  errorMessage?: string;
}

export function RunInspectorPanel({
  traces,
  runStatus,
  durationMs,
  totalTokens,
  errorMessage,
}: RunInspectorPanelProps) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const finalMarkdown = traces
    .slice()
    .reverse()
    .find(
      (tr) =>
        tr.status === "COMPLETED" &&
        tr.output &&
        typeof tr.output === "object" &&
        "markdown" in (tr.output as Record<string, unknown>)
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {t.studio.runInspector}
          </span>
          {runStatus !== "IDLE" && (
            <span
              data-testid="run-status-badge"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                runStatus === "COMPLETED"
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : runStatus === "FAILED"
                  ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                  : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
              }`}
            >
              {t.runs.statuses[runStatus]}
            </span>
          )}
        </div>

        {runStatus !== "IDLE" && (
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {durationMs} ms
            </span>
            <span className="flex items-center gap-1">
              <Coins className="h-3.5 w-3.5" />
              {totalTokens} tokens
            </span>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      {finalMarkdown && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 prose prose-sm dark:prose-invert max-w-none">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeSanitize]}
          >
            {String((finalMarkdown.output as Record<string, unknown>).markdown)}
          </ReactMarkdown>
        </div>
      )}

      {traces.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.runs.empty}
        </p>
      ) : (
        <div className="space-y-1.5">
          {traces.map((trace) => {
            const isOpen = !!expanded[trace.nodeId];
            return (
              <div
                key={`${trace.nodeId}-${trace.executionOrder}`}
                data-testid={`trace-row-${trace.nodeId}`}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => ({
                      ...prev,
                      [trace.nodeId]: !prev[trace.nodeId],
                    }))
                  }
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    {trace.status === "COMPLETED" && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    )}
                    {trace.status === "FAILED" && (
                      <XCircle className="h-3.5 w-3.5 text-rose-500" />
                    )}
                    {trace.status === "SKIPPED" && (
                      <SkipForward className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {trace.nodeLabel}
                    </span>
                    <code className="text-[10px] text-slate-400">
                      {trace.nodeId}
                    </code>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-500">
                    <span>{trace.durationMs} ms</span>
                    <span>{trace.estimatedTokens} tok</span>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 grid gap-2 sm:grid-cols-2 text-[11px]">
                    <div>
                      <p className="font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t.runs.input}
                      </p>
                      <pre className="max-h-40 overflow-auto rounded bg-white dark:bg-slate-900 p-2 border border-slate-200 dark:border-slate-800">
                        {JSON.stringify(trace.input, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {trace.errorMessage ? t.runs.error : t.runs.output}
                      </p>
                      <pre className="max-h-40 overflow-auto rounded bg-white dark:bg-slate-900 p-2 border border-slate-200 dark:border-slate-800">
                        {trace.errorMessage
                          ? trace.errorMessage
                          : JSON.stringify(trace.output, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
