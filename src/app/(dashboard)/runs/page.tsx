"use client";

import React, { useEffect, useState } from "react";
import { Clock, Coins, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import { RunInspectorPanel } from "@/components/inspector/RunInspectorPanel";
import type { NodeExecutionTrace, NodeType } from "@/engine/types";

interface RunRow {
  id: string;
  workflowId: string;
  workflowName: string;
  triggerType: string;
  providerMode: string;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  durationMs: number;
  totalTokens: number;
  errorMessage: string | null;
  startedAt: string;
}

export default function RunsPage() {
  const { t } = useI18n();
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRun, setSelectedRun] = useState<RunRow | null>(null);
  const [selectedTraces, setSelectedTraces] = useState<NodeExecutionTrace[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    fetch("/api/runs")
      .then((r) => r.json())
      .then((data) => setRuns(data.runs ?? []))
      .finally(() => setLoading(false));
  }, []);

  const handleSelectRun = async (run: RunRow) => {
    setSelectedRun(run);
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/runs/${run.id}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.traces)) {
        setSelectedTraces(
          data.traces.map(
            (tr: {
              nodeId: string;
              nodeType: NodeType;
              nodeLabel: string;
              status: NodeExecutionTrace["status"];
              inputJson: unknown;
              outputJson: unknown;
              errorMessage: string | null;
              durationMs: number;
              estimatedTokens: number;
              executionOrder: number;
              startedAt: string;
              finishedAt: string | null;
            }) => ({
              nodeId: tr.nodeId,
              nodeType: tr.nodeType,
              nodeLabel: tr.nodeLabel,
              status: tr.status,
              input: tr.inputJson,
              output: tr.outputJson,
              errorMessage: tr.errorMessage ?? undefined,
              durationMs: tr.durationMs,
              estimatedTokens: tr.estimatedTokens,
              executionOrder: tr.executionOrder,
              startedAt: tr.startedAt,
              finishedAt: tr.finishedAt ?? tr.startedAt,
            })
          )
        );
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          {t.runs.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t.runs.subtitle}
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          {t.common.loading}
        </div>
      ) : runs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          {t.runs.empty}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="space-y-2">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => handleSelectRun(run)}
                className={`w-full text-left rounded-xl border p-3.5 transition-all ${
                  selectedRun?.id === run.id
                    ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                    : "border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 hover:border-indigo-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {run.workflowName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold">
                    {run.status === "COMPLETED" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-500" />
                    )}
                    {t.runs.statuses[run.status]}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{run.providerMode}</span>
                  <span>{run.triggerType}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {run.durationMs} ms
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Coins className="h-3 w-3" /> {run.totalTokens} tok
                  </span>
                  <span>{new Date(run.startedAt).toLocaleString()}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-5">
            {!selectedRun ? (
              <p className="text-sm text-slate-500">
                Selecciona una ejecución para inspeccionar sus trazas por nodo.
              </p>
            ) : loadingDetail ? (
              <div className="flex items-center py-10 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                {t.common.loading}
              </div>
            ) : (
              <RunInspectorPanel
                traces={selectedTraces}
                runStatus={selectedRun.status}
                durationMs={selectedRun.durationMs}
                totalTokens={selectedRun.totalTokens}
                errorMessage={selectedRun.errorMessage ?? undefined}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
