"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
  BackgroundVariant,
} from "@xyflow/react";
import {
  Save,
  Play,
  Wand2,
  Download,
  History,
  Webhook,
  Plus,
  Loader2,
  Smartphone,
  LayoutGrid,
  Copy,
  Check,
  X,
} from "lucide-react";
import { NexoNode, type NexoNodeData } from "./NexoNode";
import { applyAutoLayout } from "./auto-layout";
import { NodePropertiesPanel } from "@/components/inspector/NodePropertiesPanel";
import { RunInspectorPanel } from "@/components/inspector/RunInspectorPanel";
import { MobileStepperView } from "@/components/mobile/MobileStepperView";
import {
  NODE_CATALOG,
  type EngineEvent,
  type NodeCategory,
  type NodeExecutionTrace,
  type NodeType,
} from "@/engine/types";
import { useI18n } from "@/lib/i18n/context";
import type { StoredWorkflowGraph, TeamRole } from "@/db/schema";

interface WorkflowStudioProps {
  workflow: {
    id: string;
    name: string;
    description: string;
    visibility: "PRIVATE" | "TEAM";
    status: "DRAFT" | "PUBLISHED";
    currentVersion: number;
    graphJson: StoredWorkflowGraph;
  };
  versions: Array<{
    id: string;
    versionNumber: number;
    changeNote: string;
    graphJson: StoredWorkflowGraph;
    createdAt: string;
  }>;
  role: TeamRole;
}

const nodeTypes = {
  nexo: NexoNode,
};

function toFlowNodes(graph: StoredWorkflowGraph): Node<NexoNodeData>[] {
  return graph.nodes.map((n) => ({
    id: n.id,
    type: "nexo",
    position: n.position,
    data: {
      label: String(n.data.label ?? n.id),
      nodeType: n.type as NodeType,
      config: (n.data.config as Record<string, unknown>) ?? {},
      onError: n.data.onError as "stop" | "continue" | undefined,
      retryCount: n.data.retryCount as number | undefined,
    },
  }));
}

function toFlowEdges(graph: StoredWorkflowGraph): Edge[] {
  return graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? "default",
    targetHandle: e.targetHandle ?? undefined,
    label: e.label,
    animated: false,
  }));
}

export function WorkflowStudio({
  workflow,
  versions: initialVersions,
  role,
}: WorkflowStudioProps) {
  const { locale, t } = useI18n();
  const canEdit = role === "ADMIN" || role === "EDITOR";
  const canRun = role === "ADMIN" || role === "EDITOR" || role === "OPERATOR";

  const [name, setName] = useState(workflow.name);
  const [visibility, setVisibility] = useState<"PRIVATE" | "TEAM">(
    workflow.visibility
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<NexoNodeData>>(
    toFlowNodes(workflow.graphJson)
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    toFlowEdges(workflow.graphJson)
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    workflow.graphJson.nodes[0]?.id ?? null
  );
  const [providerMode, setProviderMode] = useState<"MOCK" | "GEMINI">("MOCK");
  const [inputPayloadText, setInputPayloadText] = useState(() => {
    const triggerNode = workflow.graphJson.nodes.find((n) =>
      n.type.startsWith("trigger_")
    );
    const sample =
      (triggerNode?.data?.config as Record<string, unknown> | undefined)
        ?.sampleInput ?? {
        message: "Hola NexoFlow, procesa esta solicitud de prueba.",
      };
    return JSON.stringify(sample, null, 2);
  });

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<
    "IDLE" | "RUNNING" | "COMPLETED" | "FAILED"
  >("IDLE");
  const [traces, setTraces] = useState<NodeExecutionTrace[]>([]);
  const [runDurationMs, setRunDurationMs] = useState(0);
  const [runTokens, setRunTokens] = useState(0);
  const [runError, setRunError] = useState<string | undefined>();

  const [mobileMode, setMobileMode] = useState<"stepper" | "canvas">("stepper");
  const [showVersions, setShowVersions] = useState(false);
  const [versions, setVersions] = useState(initialVersions);
  const [showWebhook, setShowWebhook] = useState(false);
  const [webhookToken, setWebhookToken] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const selectedNode = useMemo(() => {
    const found = nodes.find((n) => n.id === selectedNodeId);
    if (!found) return null;
    return {
      id: found.id,
      type: found.data.nodeType,
      label: found.data.label,
      config: found.data.config,
      onError: found.data.onError as "stop" | "continue" | undefined,
      retryCount: found.data.retryCount as number | undefined,
    };
  }, [nodes, selectedNodeId]);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!canEdit) return;
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: `e_${connection.source}_${connection.target}_${Date.now()}`,
            label:
              connection.sourceHandle && connection.sourceHandle !== "default"
                ? connection.sourceHandle
                : undefined,
          },
          eds
        )
      );
    },
    [canEdit, setEdges]
  );

  const serializeGraph = useCallback((): StoredWorkflowGraph => {
    return {
      nodes: nodes.map((n) => ({
        id: n.id,
        type: n.data.nodeType,
        position: n.position,
        data: {
          label: n.data.label,
          config: n.data.config,
          onError: n.data.onError,
          retryCount: n.data.retryCount,
        },
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? "default",
        targetHandle: e.targetHandle ?? null,
        label: typeof e.label === "string" ? e.label : undefined,
      })),
    };
  }, [nodes, edges]);

  const handleAddNode = (nodeType: NodeType) => {
    if (!canEdit) return;
    const catalogItem = NODE_CATALOG.find((c) => c.type === nodeType);
    if (!catalogItem) return;
    const prefix = nodeType.split("_")[1] || "node";
    const id = `${prefix}_${nodes.length + 1}`;
    const newNode: Node<NexoNodeData> = {
      id,
      type: "nexo",
      position: {
        x: 120 + (nodes.length % 4) * 260,
        y: 120 + Math.floor(nodes.length / 4) * 140,
      },
      data: {
        label: locale === "en" ? catalogItem.nameEn : catalogItem.nameEs,
        nodeType,
        config: structuredClone(catalogItem.defaultConfig),
      },
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(id);
  };

  const handleUpdateNode = (
    nodeId: string,
    patch: {
      label?: string;
      config?: Record<string, unknown>;
      onError?: "stop" | "continue";
      retryCount?: number;
    }
  ) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              data: {
                ...n.data,
                ...(patch.label !== undefined ? { label: patch.label } : {}),
                ...(patch.config !== undefined ? { config: patch.config } : {}),
                ...(patch.onError !== undefined ? { onError: patch.onError } : {}),
                ...(patch.retryCount !== undefined
                  ? { retryCount: patch.retryCount }
                  : {}),
              },
            }
          : n
      )
    );
  };

  const handleDeleteNode = (nodeId: string) => {
    if (!canEdit) return;
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) =>
      eds.filter((e) => e.source !== nodeId && e.target !== nodeId)
    );
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
    }
  };

  const handleAutoLayout = () => {
    setNodes((nds) => applyAutoLayout(nds, edges, "LR") as Node<NexoNodeData>[]);
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    setSaveMessage("");
    try {
      const graphJson = serializeGraph();
      const res = await fetch(`/api/workflows/${workflow.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          visibility,
          graphJson,
          changeNote: `Updated in studio (${nodes.length} nodes)`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveMessage(
          Array.isArray(data.details)
            ? data.details.join(" | ")
            : data.error || t.common.errorGeneric
        );
        return;
      }
      setSaveMessage(t.studio.saved);
      setVersions((prev) => [
        {
          id: `v_${Date.now()}`,
          versionNumber: data.workflow.currentVersion,
          changeNote: `Updated in studio (${nodes.length} nodes)`,
          graphJson,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setTimeout(() => setSaveMessage(""), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleRun = async () => {
    if (!canRun) return;
    setRunning(true);
    setRunStatus("RUNNING");
    setTraces([]);
    setRunError(undefined);
    setRunDurationMs(0);
    setRunTokens(0);

    // Reset runtime indicators & animate edges
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        data: { ...n.data, runtimeStatus: undefined, runtimeDurationMs: undefined },
      }))
    );
    setEdges((eds) => eds.map((e) => ({ ...e, animated: true })));

    let parsedInput: Record<string, unknown> = {};
    try {
      parsedInput = JSON.parse(inputPayloadText || "{}");
    } catch {
      parsedInput = { message: inputPayloadText };
    }

    try {
      const res = await fetch(`/api/workflows/${workflow.id}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: parsedInput,
          providerMode,
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        setRunStatus("FAILED");
        setRunError(errJson.error || t.common.errorGeneric);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const evt = JSON.parse(jsonStr) as EngineEvent;

          if (evt.type === "node:started") {
            setNodes((nds) =>
              nds.map((n) =>
                n.id === evt.nodeId
                  ? { ...n, data: { ...n.data, runtimeStatus: "RUNNING" } }
                  : n
              )
            );
          } else if (
            evt.type === "node:completed" ||
            evt.type === "node:failed" ||
            evt.type === "node:skipped"
          ) {
            setTraces((prev) => [...prev, evt.trace]);
            setNodes((nds) =>
              nds.map((n) =>
                n.id === evt.trace.nodeId
                  ? {
                      ...n,
                      data: {
                        ...n.data,
                        runtimeStatus: evt.trace.status,
                        runtimeDurationMs: evt.trace.durationMs,
                      },
                    }
                  : n
              )
            );
          } else if (evt.type === "run:completed") {
            setRunStatus(evt.status);
            setRunDurationMs(evt.durationMs);
            setRunTokens(evt.totalTokens);
            setRunError(evt.errorMessage);
          }
        }
      }
    } catch (err) {
      setRunStatus("FAILED");
      setRunError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setRunning(false);
      setEdges((eds) => eds.map((e) => ({ ...e, animated: false })));
    }
  };

  const handleExportJson = () => {
    const data = {
      name,
      description: workflow.description,
      graphJson: serializeGraph(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "workflow"}.nexoflow.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateWebhook = async () => {
    const res = await fetch(`/api/workflows/${workflow.id}/webhook`, {
      method: "POST",
    });
    const data = await res.json();
    if (res.ok && data.endpoint) {
      setWebhookToken(`${window.location.origin}${data.endpoint}`);
    }
  };

  const categories: NodeCategory[] = ["trigger", "ai", "logic", "action"];

  return (
    <div className="flex-1 flex flex-col min-h-[calc(100vh-3.5rem)]">
      {/* Studio Top Toolbar */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <input
            type="text"
            disabled={!canEdit}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Workflow name"
            className="w-44 sm:w-64 rounded-lg border border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-indigo-500 bg-transparent px-2 py-1 text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
          />
          <select
            disabled={!canEdit}
            value={visibility}
            onChange={(e) =>
              setVisibility(e.target.value as "PRIVATE" | "TEAM")
            }
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-medium"
          >
            <option value="TEAM">{t.workflows.teamShared}</option>
            <option value="PRIVATE">{t.workflows.private}</option>
          </select>
          {saveMessage && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {saveMessage}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Provider Selector */}
          <select
            value={providerMode}
            onChange={(e) =>
              setProviderMode(e.target.value as "MOCK" | "GEMINI")
            }
            data-testid="provider-mode-select"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="MOCK">{t.studio.mockMode}</option>
            <option value="GEMINI">{t.studio.geminiMode}</option>
          </select>

          <button
            type="button"
            onClick={handleAutoLayout}
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium hover:border-indigo-400"
          >
            <Wand2 className="h-3.5 w-3.5 text-indigo-500" />
            <span>{t.studio.autoLayout}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowVersions(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium hover:border-indigo-400"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.studio.versions}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowWebhook(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium hover:border-indigo-400"
          >
            <Webhook className="h-3.5 w-3.5 text-cyan-500" />
            <span className="hidden md:inline">{t.studio.webhook}</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            title={t.workflows.exportJson}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium hover:border-indigo-400"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              data-testid="save-workflow-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{saving ? t.studio.saving : t.studio.save}</span>
            </button>
          )}

          {canRun && (
            <button
              type="button"
              disabled={running}
              onClick={handleRun}
              data-testid="run-workflow-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
            >
              {running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{running ? t.studio.running : t.studio.run}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Mode Switcher */}
      <div className="md:hidden flex items-center justify-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2">
        <button
          type="button"
          onClick={() => setMobileMode("stepper")}
          className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${
            mobileMode === "stepper"
              ? "bg-indigo-600 text-white"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          {t.studio.mobileSteps}
        </button>
        <button
          type="button"
          onClick={() => setMobileMode("canvas")}
          className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${
            mobileMode === "canvas"
              ? "bg-indigo-600 text-white"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          {t.studio.canvasView}
        </button>
      </div>

      {/* Main Studio Grid */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-[240px_1fr_300px] min-h-[520px]">
        {/* Left Node Palette (Desktop) */}
        <aside className="hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-950/85 overflow-y-auto p-3 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t.studio.nodePalette}
          </h2>
          {categories.map((cat) => (
            <div key={cat} className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t.studio.categories[cat]}
              </p>
              <div className="space-y-1">
                {NODE_CATALOG.filter((item) => item.category === cat).map(
                  (item) => (
                    <button
                      key={item.type}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleAddNode(item.type)}
                      data-testid={`add-node-${item.type}`}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 disabled:opacity-50 transition-colors"
                    >
                      <span className="truncate">
                        {locale === "en" ? item.nameEn : item.nameEs}
                      </span>
                      <Plus className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    </button>
                  )
                )}
              </div>
            </div>
          ))}
        </aside>

        {/* Center Canvas / Mobile Stepper */}
        <section className="relative min-h-[420px] md:min-h-[540px] flex flex-col">
          <div
            className={`flex-1 ${
              mobileMode === "stepper" ? "hidden md:block" : "block"
            }`}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={canEdit ? onNodesChange : undefined}
              onEdgesChange={canEdit ? onEdgesChange : undefined}
              onConnect={onConnect}
              onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
              fitView
              proOptions={{ hideAttribution: true }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={1.2}
                color="#6366f140"
              />
              <Controls />
              <MiniMap
                pannable
                zoomable
                nodeColor="#6366f1"
                className="hidden sm:block !rounded-xl"
              />
            </ReactFlow>
          </div>

          {mobileMode === "stepper" && (
            <div className="md:hidden">
              <MobileStepperView
                nodes={nodes.map((n) => ({
                  id: n.id,
                  type: n.data.nodeType,
                  label: n.data.label,
                  config: n.data.config,
                }))}
                selectedNodeId={selectedNodeId}
                traces={traces}
                onSelectNode={(id) => setSelectedNodeId(id)}
              />
            </div>
          )}
        </section>

        {/* Right Property Inspector */}
        <aside className="border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 flex flex-col">
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.studio.properties}
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto">
            <NodePropertiesPanel
              workflowId={workflow.id}
              node={selectedNode}
              canEdit={canEdit}
              canRun={canRun}
              providerMode={providerMode}
              onChange={handleUpdateNode}
              onDelete={handleDeleteNode}
            />
          </div>
        </aside>
      </div>

      {/* Bottom Run Input + Live Run Inspector */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 p-4 grid gap-4 lg:grid-cols-[320px_1fr]">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
            {t.studio.inputPayload}
          </label>
          <textarea
            rows={5}
            value={inputPayloadText}
            onChange={(e) => setInputPayloadText(e.target.value)}
            data-testid="run-input-payload"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 text-xs font-mono focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <RunInspectorPanel
          traces={traces}
          runStatus={runStatus}
          durationMs={runDurationMs}
          totalTokens={runTokens}
          errorMessage={runError}
        />
      </div>

      {/* Versions Modal */}
      {showVersions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {t.studio.versionHistory}
              </h3>
              <button
                type="button"
                onClick={() => setShowVersions(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      v{v.versionNumber} — {v.changeNote || "Snapshot"}
                    </p>
                    <p className="text-slate-500">
                      {new Date(v.createdAt).toLocaleString()}
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setNodes(toFlowNodes(v.graphJson));
                        setEdges(toFlowEdges(v.graphJson));
                        setShowVersions(false);
                      }}
                      className="rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                    >
                      {t.studio.restoreVersion}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Webhook Modal */}
      {showWebhook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {t.studio.webhookTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowWebhook(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t.studio.webhookHint}
            </p>
            {webhookToken && (
              <div className="flex items-center gap-2 rounded-xl border border-cyan-300 dark:border-cyan-800 bg-cyan-50/60 dark:bg-cyan-950/40 p-2.5 text-xs font-mono">
                <span className="truncate flex-1">{webhookToken}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(webhookToken);
                    setCopiedWebhook(true);
                    setTimeout(() => setCopiedWebhook(false), 2000);
                  }}
                  className="shrink-0 rounded bg-white dark:bg-slate-800 px-2 py-1"
                >
                  {copiedWebhook ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleGenerateWebhook}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                {t.studio.webhookGenerate}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
