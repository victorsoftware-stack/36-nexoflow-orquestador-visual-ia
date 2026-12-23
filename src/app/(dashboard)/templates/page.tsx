"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, ArrowRight, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { StoredWorkflowGraph, TeamRole } from "@/db/schema";

interface TemplateItem {
  id: string;
  slug: string;
  category: string;
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  graphJson: StoredWorkflowGraph;
}

export default function TemplatesPage() {
  const router = useRouter();
  const { locale, t } = useI18n();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [role, setRole] = useState<TeamRole>("VIEWER");
  const [loading, setLoading] = useState(true);
  const [cloningSlug, setCloningSlug] = useState<string | null>(null);

  const canEdit = role === "ADMIN" || role === "EDITOR";

  useEffect(() => {
    fetch("/api/templates")
      .then((r) => r.json())
      .then((data) => {
        setTemplates(data.templates ?? []);
        setRole(data.role ?? "VIEWER");
      })
      .finally(() => setLoading(false));
  }, []);

  const handleClone = async (slug: string) => {
    setCloningSlug(slug);
    try {
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, locale }),
      });
      const data = await res.json();
      if (res.ok && data.workflow?.id) {
        router.push(`/workflows/${data.workflow.id}`);
      }
    } finally {
      setCloningSlug(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          {t.templates.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t.templates.subtitle}
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          {t.common.loading}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl) => (
            <div
              key={tpl.slug}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/85 p-5 shadow-sm"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-indigo-700 dark:text-indigo-300">
                    <Sparkles className="h-3 w-3" />
                    {tpl.category}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {tpl.graphJson.nodes.length} {t.workflows.nodesCount}
                  </span>
                </div>
                <h2 className="font-bold text-slate-900 dark:text-white">
                  {locale === "en" ? tpl.nameEn : tpl.nameEs}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {locale === "en" ? tpl.descriptionEn : tpl.descriptionEs}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!canEdit || cloningSlug === tpl.slug}
                  onClick={() => handleClone(tpl.slug)}
                  data-testid={`clone-template-${tpl.slug}`}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {cloningSlug === tpl.slug ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {cloningSlug === tpl.slug
                      ? t.templates.cloning
                      : t.templates.useTemplate}
                  </span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
