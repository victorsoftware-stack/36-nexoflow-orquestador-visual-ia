"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Trash2, Plus, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

interface CredentialItem {
  id: string;
  provider: "gemini" | "http_bearer" | "custom";
  label: string;
  keyHint: string;
  createdAt: string;
}

export default function VaultPage() {
  const { t } = useI18n();
  const [credentials, setCredentials] = useState<CredentialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [provider, setProvider] = useState<"gemini" | "http_bearer" | "custom">(
    "gemini"
  );
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadCredentials = async () => {
    try {
      const res = await fetch("/api/credentials");
      const data = await res.json();
      if (res.ok) setCredentials(data.credentials ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/credentials")
      .then((r) => r.json())
      .then((data) => {
        if (active) setCredentials(data.credentials ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, label, secret }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t.common.errorGeneric);
        return;
      }
      setLabel("");
      setSecret("");
      await loadCredentials();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/credentials/${id}`, { method: "DELETE" });
    if (res.ok) {
      setCredentials((prev) => prev.filter((c) => c.id !== id));
    }
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <KeyRound className="h-6 w-6 text-indigo-500" />
          {t.vault.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {t.vault.subtitle}
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-5 space-y-4 shadow-sm"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          <span>AES-256-GCM Authenticated Encryption · Per-User Isolation</span>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t.vault.provider}
            </label>
            <select
              value={provider}
              onChange={(e) =>
                setProvider(
                  e.target.value as "gemini" | "http_bearer" | "custom"
                )
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="gemini">Google Gemini API</option>
              <option value="http_bearer">HTTP Bearer Token</option>
              <option value="custom">Custom API Key</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t.vault.label}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Mi Gemini Free Tier"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t.vault.secret}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="AIza..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>{saving ? t.common.loading : t.vault.saveKey}</span>
        </button>
      </form>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          {t.common.loading}
        </div>
      ) : credentials.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
          {t.vault.empty}
        </div>
      ) : (
        <div className="space-y-2">
          {credentials.map((cred) => (
            <div
              key={cred.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-4 py-3"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {cred.label}
                </p>
                <p className="text-xs text-slate-500 font-mono">
                  {cred.provider} · {cred.keyHint} ·{" "}
                  {new Date(cred.createdAt).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(cred.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.vault.delete}
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
