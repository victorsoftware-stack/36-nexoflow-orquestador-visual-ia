"use client";

import React, { useState } from "react";
import { Play, Trash2, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import { NODE_CATALOG_MAP, type NodeExecutionTrace, type NodeType } from "@/engine/types";

interface NodePropertiesPanelProps {
  workflowId: string;
  node: {
    id: string;
    type: NodeType;
    label: string;
    config: Record<string, unknown>;
    onError?: "stop" | "continue";
    retryCount?: number;
  } | null;
  canEdit: boolean;
  canRun: boolean;
  providerMode: "MOCK" | "GEMINI";
  onChange: (
    nodeId: string,
    patch: {
      label?: string;
      config?: Record<string, unknown>;
      onError?: "stop" | "continue";
      retryCount?: number;
    }
  ) => void;
  onDelete: (nodeId: string) => void;
}

export function NodePropertiesPanel({
  workflowId,
  node,
  canEdit,
  canRun,
  providerMode,
  onChange,
  onDelete,
}: NodePropertiesPanelProps) {
  const { locale, t } = useI18n();
  const [testing, setTesting] = useState(false);
  const [testTrace, setTestTrace] = useState<NodeExecutionTrace | null>(null);

  if (!node) {
    return (
      <div className="p-4 text-sm text-slate-500 dark:text-slate-400">
        {t.studio.selectNodeHint}
      </div>
    );
  }

  const meta = NODE_CATALOG_MAP[node.type];
  const cfg = node.config ?? {};

  const updateCfg = (key: string, value: unknown) => {
    onChange(node.id, { config: { ...cfg, [key]: value } });
  };

  const handleTestNode = async () => {
    setTesting(true);
    setTestTrace(null);
    try {
      const res = await fetch(`/api/workflows/${workflowId}/test-node`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          node: {
            id: node.id,
            type: node.type,
            position: { x: 0, y: 0 },
            data: {
              label: node.label,
              config: cfg,
              onError: node.onError,
              retryCount: node.retryCount,
            },
          },
          mockScope: {
            input: {
              message: "Mensaje de prueba urgente sobre facturación",
              priority: "high",
              customerName: "Cliente Demo",
            },
          },
          providerMode,
        }),
      });
      const data = await res.json();
      if (data.trace) {
        setTestTrace(data.trace);
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="p-4 space-y-4 overflow-y-auto h-full">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            {locale === "en" ? meta.nameEn : meta.nameEs}
          </span>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ID: <code>{node.id}</code> · Ref: <code>{`{{${node.id}.output}}`}</code>
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => onDelete(node.id)}
            title={t.studio.deleteNode}
            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Label */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
          Label
        </label>
        <input
          type="text"
          disabled={!canEdit}
          value={node.label}
          onChange={(e) => onChange(node.id, { label: e.target.value })}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
        />
      </div>

      {/* Dynamic fields per node type */}
      {node.type === "ai_llm_chat" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Model
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={String(cfg.model ?? "gemini-2.0-flash")}
              onChange={(e) => updateCfg("model", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              System Prompt (isolated)
            </label>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={String(cfg.systemPrompt ?? "")}
              onChange={(e) => updateCfg("systemPrompt", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              User Prompt
            </label>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={String(cfg.userPrompt ?? "")}
              onChange={(e) => updateCfg("userPrompt", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
        </>
      )}

      {node.type === "ai_json_extractor" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Source Text
            </label>
            <textarea
              rows={2}
              disabled={!canEdit}
              value={String(cfg.sourceText ?? "{{input.message}}")}
              onChange={(e) => updateCfg("sourceText", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Zod Fields (JSON)
            </label>
            <textarea
              rows={4}
              disabled={!canEdit}
              defaultValue={JSON.stringify(cfg.fields ?? [], null, 2)}
              onBlur={(e) => {
                try {
                  updateCfg("fields", JSON.parse(e.target.value));
                } catch {
                  // ignore invalid JSON while editing
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
        </>
      )}

      {node.type === "ai_classifier_router" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Input Text
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={String(cfg.inputText ?? "{{input.message}}")}
              onChange={(e) => updateCfg("inputText", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Categories (comma separated)
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={
                Array.isArray(cfg.categories)
                  ? cfg.categories.join(", ")
                  : "urgent, general"
              }
              onChange={(e) =>
                updateCfg(
                  "categories",
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Instructions
            </label>
            <textarea
              rows={2}
              disabled={!canEdit}
              value={String(cfg.instructions ?? "")}
              onChange={(e) => updateCfg("instructions", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </div>
        </>
      )}

      {node.type === "ai_summarizer" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Source Text
            </label>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={String(cfg.sourceText ?? "{{input.message}}")}
              onChange={(e) => updateCfg("sourceText", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Max Words
            </label>
            <input
              type="number"
              disabled={!canEdit}
              value={Number(cfg.maxWords ?? 120)}
              onChange={(e) => updateCfg("maxWords", Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </div>
        </>
      )}

      {node.type === "logic_if_switch" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Left Value
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={String(cfg.leftValue ?? "")}
              onChange={(e) => updateCfg("leftValue", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Operator (Declarative, anti-RCE)
            </label>
            <select
              disabled={!canEdit}
              value={String(cfg.operator ?? "eq")}
              onChange={(e) => updateCfg("operator", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="eq">eq (equals)</option>
              <option value="neq">neq (not equals)</option>
              <option value="contains">contains</option>
              <option value="not_contains">not_contains</option>
              <option value="starts_with">starts_with</option>
              <option value="gt">gt (&gt;)</option>
              <option value="lt">lt (&lt;)</option>
              <option value="is_not_empty">is_not_empty</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Right Value
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={String(cfg.rightValue ?? "")}
              onChange={(e) => updateCfg("rightValue", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
        </>
      )}

      {node.type === "logic_template" && (
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Template
          </label>
          <textarea
            rows={4}
            disabled={!canEdit}
            value={String(cfg.template ?? "")}
            onChange={(e) => updateCfg("template", e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
      )}

      {node.type === "logic_transform" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Operation
            </label>
            <select
              disabled={!canEdit}
              value={String(cfg.operation ?? "trim_and_normalize")}
              onChange={(e) => updateCfg("operation", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="trim_and_normalize">trim_and_normalize</option>
              <option value="uppercase">uppercase</option>
              <option value="lowercase">lowercase</option>
              <option value="word_count">word_count</option>
              <option value="extract_lines">extract_lines</option>
              <option value="json_parse">json_parse</option>
              <option value="pick_fields">pick_fields</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Source Value
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={String(cfg.sourceValue ?? "")}
              onChange={(e) => updateCfg("sourceValue", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
        </>
      )}

      {node.type === "action_http_request" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Public HTTPS URL (Anti-SSRF enforced)
            </label>
            <input
              type="url"
              disabled={!canEdit}
              value={String(cfg.url ?? "")}
              onChange={(e) => updateCfg("url", e.target.value)}
              placeholder="https://api.example.com/v1/resource"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Method
            </label>
            <select
              disabled={!canEdit}
              value={String(cfg.method ?? "GET")}
              onChange={(e) => updateCfg("method", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
            </select>
          </div>
        </>
      )}

      {node.type === "action_markdown_output" && (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Title
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={String(cfg.title ?? "")}
              onChange={(e) => updateCfg("title", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Markdown Template
            </label>
            <textarea
              rows={4}
              disabled={!canEdit}
              value={String(cfg.template ?? "")}
              onChange={(e) => updateCfg("template", e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
            />
          </div>
        </>
      )}

      {/* Resilience policy */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            On Error
          </label>
          <select
            disabled={!canEdit}
            value={node.onError ?? "stop"}
            onChange={(e) =>
              onChange(node.id, {
                onError: e.target.value as "stop" | "continue",
              })
            }
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
          >
            <option value="stop">Stop flow</option>
            <option value="continue">Continue</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Retries
          </label>
          <select
            disabled={!canEdit}
            value={node.retryCount ?? 0}
            onChange={(e) =>
              onChange(node.id, { retryCount: Number(e.target.value) })
            }
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
          >
            <option value={0}>0</option>
            <option value={1}>1</option>
            <option value={2}>2</option>
          </select>
        </div>
      </div>

      {/* Single node test */}
      {canRun && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            disabled={testing}
            onClick={handleTestNode}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>{testing ? t.studio.testingNode : t.studio.testNode}</span>
          </button>

          {testTrace && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 font-semibold">
                  {testTrace.status === "COMPLETED" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-rose-500" />
                  )}
                  {testTrace.status}
                </span>
                <span className="text-slate-500">{testTrace.durationMs} ms</span>
              </div>
              {testTrace.errorMessage ? (
                <p className="text-rose-600 dark:text-rose-400">
                  {testTrace.errorMessage}
                </p>
              ) : (
                <pre className="max-h-36 overflow-auto rounded bg-white dark:bg-slate-900 p-2 text-[11px]">
                  {JSON.stringify(testTrace.output, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
