"use client";

import React from "react";
import { ArrowDown, CheckCircle2, XCircle, Loader2, SkipForward } from "lucide-react";
import { NODE_CATALOG_MAP, type NodeExecutionTrace, type NodeType } from "@/engine/types";
import { useI18n } from "@/lib/i18n/context";

interface MobileStepperViewProps {
  nodes: Array<{
    id: string;
    type: NodeType;
    label: string;
    config: Record<string, unknown>;
  }>;
  selectedNodeId: string | null;
  traces: NodeExecutionTrace[];
  onSelectNode: (id: string) => void;
}

export function MobileStepperView({
  nodes,
  selectedNodeId,
  traces,
  onSelectNode,
}: MobileStepperViewProps) {
  const { locale } = useI18n();
  const traceMap = new Map(traces.map((tr) => [tr.nodeId, tr]));

  return (
    <div className="p-4 space-y-2 overflow-y-auto" data-testid="mobile-stepper-view">
      {nodes.map((node, index) => {
        const meta = NODE_CATALOG_MAP[node.type];
        const trace = traceMap.get(node.id);
        const isSelected = selectedNodeId === node.id;

        return (
          <React.Fragment key={node.id}>
            <button
              type="button"
              onClick={() => onSelectNode(node.id)}
              className={`w-full text-left rounded-xl border p-3.5 transition-all ${
                isSelected
                  ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30 ring-1 ring-indigo-500"
                  : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {node.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {locale === "en" ? meta.nameEn : meta.nameEs} ·{" "}
                      <code>{node.id}</code>
                    </p>
                  </div>
                </div>

                {trace?.status === "COMPLETED" && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                )}
                {trace?.status === "FAILED" && (
                  <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                )}
                {trace?.status === "RUNNING" && (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-500 shrink-0" />
                )}
                {trace?.status === "SKIPPED" && (
                  <SkipForward className="h-4 w-4 text-slate-400 shrink-0" />
                )}
              </div>
            </button>

            {index < nodes.length - 1 && (
              <div className="flex justify-center">
                <ArrowDown className="h-4 w-4 text-slate-400" />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
