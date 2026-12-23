"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Upload,
  Workflow as WorkflowIcon,
  Trash2,
  ArrowRight,
  Lock,
  Users,
  Loader2,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { StoredWorkflowGraph, TeamRole } from "@/db/schema";

interface WorkflowItem {
  id: string;
  name: string;
  description: string;
  visibility: "PRIVATE" | "TEAM";
  status: "DRAFT" | "PUBLISHED";
  currentVersion: number;
  graphJson: StoredWorkflowGraph;
  updatedAt: string;
}

export default function WorkflowsPage() {
  const router = useRouter();
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [workflows, setWorkflows] = useState<WorkflowItem[]>([]);
  const [role, setRole] = useState<TeamRole>("VIEWER");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newVisibility, setNewVisibility] = useState<"TEAM" | "PRIVATE">("TEAM");
  const [error, setError] = useState("");

  const canEdit = role === "ADMIN" || role === "EDITOR";

  useEffect(() => {
    let active = true;
    fetch("/api/workflows")
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setWorkflows(data.workflows ?? []);
        setRole(data.role ?? "VIEWER");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          description: newDesc,
          visibility: newVisibility,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.errorGeneric);
        return;
      }
      router.push(`/workflows/${data.workflow.id}`);
    } finally {
      setCreating(false);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: parsed.name || file.name.replace(/\.json$/i, ""),
          description: parsed.description || "Imported JSON workflow",
          visibility: "TEAM",
          graphJson: parsed.graphJson ?? parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          Array.isArray(data.details)
            ? data.details.join(" | ")
            : data.error || t.common.errorGeneric
        );
        return;
      }
      router.push(`/workflows/${data.workflow.id}`);
    } catch {
      setError("Invalid JSON file");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/workflows/${id}`, { method: "DELETE" });
    if (res.ok) {
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t.workflows.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.workflows.subtitle}
          </p>
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportJson}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
            >
              <Upload className="h-4 w-4" />
              <span>{t.workflows.importJson}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              data-testid="new-workflow-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              <span>{t.workflows.newWorkflow}</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          {t.common.loading}
        </div>
      ) : workflows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 p-10 text-center space-y-3">
          <WorkflowIcon className="mx-auto h-10 w-10 text-indigo-400" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.workflows.empty}
          </p>
          <Link
            href="/templates"
            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            {t.nav.templates} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {workflows.map((wf) => (
            <div
              key={wf.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/85 p-5 shadow-sm hover:border-indigo-400/70 transition-all"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {wf.visibility === "PRIVATE" ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Users className="h-3 w-3 text-cyan-500" />
                    )}
                    {wf.visibility === "PRIVATE"
                      ? t.workflows.private
                      : t.workflows.teamShared}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    v{wf.currentVersion} · {wf.graphJson?.nodes?.length ?? 0}{" "}
                    {t.workflows.nodesCount}
                  </span>
                </div>
                <h2 className="font-bold text-slate-900 dark:text-white">
                  {wf.name}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {wf.description || "—"}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <Link
                  href={`/workflows/${wf.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {t.workflows.openStudio}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleDelete(wf.id)}
                    title={t.workflows.delete}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.workflows.newWorkflow}
            </h2>
            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Nombre
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Triaje Inteligente de Leads"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Descripción
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Visibilidad
                </label>
                <select
                  value={newVisibility}
                  onChange={(e) =>
                    setNewVisibility(e.target.value as "TEAM" | "PRIVATE")
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="TEAM">{t.workflows.teamShared}</option>
                  <option value="PRIVATE">{t.workflows.private}</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {creating ? t.common.loading : t.workflows.newWorkflow}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
