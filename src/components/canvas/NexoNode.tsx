"use client";

import React from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Play,
  FileInput,
  Webhook,
  Bot,
  Braces,
  GitBranch,
  FileText,
  Split,
  Code2,
  Wand2,
  GitMerge,
  Globe,
  FileCode2,
  CheckCircle2,
  XCircle,
  Loader2,
  SkipForward,
} from "lucide-react";
import {
  NODE_CATALOG_MAP,
  type NodeCategory,
  type NodeType,
} from "@/engine/types";

export interface NexoNodeData extends Record<string, unknown> {
  label: string;
  nodeType: NodeType;
  config: Record<string, unknown>;
  runtimeStatus?: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "SKIPPED";
  runtimeDurationMs?: number;
}

const CATEGORY_STYLES: Record<
  NodeCategory,
  { border: string; headerBg: string; badge: string; iconColor: string }
> = {
  trigger: {
    border: "border-cyan-400/70 dark:border-cyan-500/50",
    headerBg: "bg-cyan-50/90 dark:bg-cyan-950/50",
    badge: "text-cyan-700 dark:text-cyan-300",
    iconColor: "text-cyan-600 dark:text-cyan-400",
  },
  ai: {
    border: "border-indigo-400/70 dark:border-indigo-500/50",
    headerBg: "bg-indigo-50/90 dark:bg-indigo-950/50",
    badge: "text-indigo-700 dark:text-indigo-300",
    iconColor: "text-indigo-600 dark:text-indigo-400",
  },
  logic: {
    border: "border-amber-400/70 dark:border-amber-500/50",
    headerBg: "bg-amber-50/90 dark:bg-amber-950/50",
    badge: "text-amber-700 dark:text-amber-300",
    iconColor: "text-amber-600 dark:text-amber-400",
  },
  action: {
    border: "border-emerald-400/70 dark:border-emerald-500/50",
    headerBg: "bg-emerald-50/90 dark:bg-emerald-950/50",
    badge: "text-emerald-700 dark:text-emerald-300",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
};

const NODE_ICONS: Record<NodeType, React.ComponentType<{ className?: string }>> = {
  trigger_manual: Play,
  trigger_form: FileInput,
  trigger_webhook: Webhook,
  ai_llm_chat: Bot,
  ai_json_extractor: Braces,
  ai_classifier_router: GitBranch,
  ai_summarizer: FileText,
  logic_if_switch: Split,
  logic_template: Code2,
  logic_transform: Wand2,
  logic_merge: GitMerge,
  action_http_request: Globe,
  action_markdown_output: FileCode2,
};

export function NexoNode({ id, data, selected }: NodeProps) {
  const nodeData = data as NexoNodeData;
  const meta = NODE_CATALOG_MAP[nodeData.nodeType] ?? NODE_CATALOG_MAP.ai_llm_chat;
  const style = CATEGORY_STYLES[meta.category];
  const Icon = NODE_ICONS[nodeData.nodeType] ?? Bot;

  const isTrigger = meta.category === "trigger";

  // Dynamic output handles for branching nodes
  let outputHandles = meta.outputs;
  if (
    nodeData.nodeType === "ai_classifier_router" &&
    Array.isArray(nodeData.config?.categories) &&
    nodeData.config.categories.length > 0
  ) {
    outputHandles = nodeData.config.categories.map(String);
  }

  const statusRing =
    nodeData.runtimeStatus === "RUNNING"
      ? "ring-2 ring-amber-400 shadow-amber-500/20"
      : nodeData.runtimeStatus === "COMPLETED"
      ? "ring-2 ring-emerald-500 shadow-emerald-500/20"
      : nodeData.runtimeStatus === "FAILED"
      ? "ring-2 ring-rose-500 shadow-rose-500/20"
      : selected
      ? "ring-2 ring-indigo-500"
      : "";

  return (
    <div
      className={`min-w-[215px] max-w-[250px] rounded-xl border bg-white dark:bg-slate-900 shadow-md transition-all ${style.border} ${statusRing}`}
    >
      {!isTrigger && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-3 !w-3 !border-2 !border-white dark:!border-slate-900 !bg-indigo-500"
        />
      )}

      <div
        className={`flex items-center justify-between gap-2 rounded-t-[11px] px-3 py-2 border-b border-slate-200/70 dark:border-slate-800 ${style.headerBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`h-4 w-4 shrink-0 ${style.iconColor}`} />
          <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
            {nodeData.label}
          </span>
        </div>

        {nodeData.runtimeStatus === "RUNNING" && (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-500" />
        )}
        {nodeData.runtimeStatus === "COMPLETED" && (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
        )}
        {nodeData.runtimeStatus === "FAILED" && (
          <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
        )}
        {nodeData.runtimeStatus === "SKIPPED" && (
          <SkipForward className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        )}
      </div>

      <div className="px-3 py-2 space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className={`font-semibold uppercase tracking-wide ${style.badge}`}>
            {meta.category}
          </span>
          <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            {id}
          </code>
        </div>

        {nodeData.runtimeDurationMs !== undefined && (
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {nodeData.runtimeDurationMs} ms
          </p>
        )}

        {outputHandles.length > 1 && (
          <div className="pt-1 flex flex-wrap gap-1 justify-end">
            {outputHandles.map((h) => (
              <span
                key={h}
                className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono text-slate-600 dark:text-slate-300"
              >
                {h}
              </span>
            ))}
          </div>
        )}
      </div>

      {outputHandles.map((handleId, idx) => {
        const topPercent =
          outputHandles.length === 1
            ? 50
            : Math.round(((idx + 1) / (outputHandles.length + 1)) * 100);
        return (
          <Handle
            key={handleId}
            id={handleId}
            type="source"
            position={Position.Right}
            style={{ top: `${topPercent}%` }}
            className="!h-3 !w-3 !border-2 !border-white dark:!border-slate-900 !bg-cyan-500"
          />
        );
      })}
    </div>
  );
}
