"use client";

import React, { useEffect, useState } from "react";
import { Users, Shield, UserPlus, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/context";
import type { TeamRole } from "@/db/schema";

interface MemberItem {
  memberId: string;
  userId: string;
  email: string;
  name: string;
  role: TeamRole;
}

export default function TeamPage() {
  const { t } = useI18n();
  const [team, setTeam] = useState<{ name: string; role: TeamRole } | null>(null);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<TeamRole>("EDITOR");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const isAdmin = team?.role === "ADMIN";

  const loadTeam = async () => {
    try {
      const res = await fetch("/api/team");
      const data = await res.json();
      if (res.ok) {
        setTeam(data.team);
        setMembers(data.members ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/team")
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setTeam(data.team ?? null);
        setMembers(data.members ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    const res = await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || t.common.errorGeneric);
      return;
    }
    setInviteEmail("");
    setMessage("Miembro actualizado correctamente.");
    await loadTeam();
  };

  const handleRoleChange = async (userId: string, role: TeamRole) => {
    const res = await fetch("/api/team", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role }),
    });
    if (res.ok) {
      setMembers((prev) =>
        prev.map((m) => (m.userId === userId ? { ...m, role } : m))
      );
    }
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Users className="h-6 w-6 text-indigo-500" />
          {t.team.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {t.team.subtitle} {team ? `(${team.name})` : ""}
        </p>
      </div>

      {isAdmin && (
        <form
          onSubmit={handleAddMember}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-5 space-y-3 shadow-sm"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {t.team.inviteTitle}
          </p>
          {error && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {message}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="colega@equipo.dev"
              className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as TeamRole)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="ADMIN">ADMIN</option>
              <option value="EDITOR">EDITOR</option>
              <option value="OPERATOR">OPERATOR</option>
              <option value="VIEWER">VIEWER</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <UserPlus className="h-4 w-4" />
              {t.team.inviteButton}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          {t.common.loading}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {members.map((m) => (
            <div
              key={m.memberId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {m.name}
                </p>
                <p className="text-xs text-slate-500">{m.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-indigo-500" />
                {isAdmin ? (
                  <select
                    value={m.role}
                    onChange={(e) =>
                      handleRoleChange(m.userId, e.target.value as TeamRole)
                    }
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="ADMIN">{t.team.roles.ADMIN}</option>
                    <option value="EDITOR">{t.team.roles.EDITOR}</option>
                    <option value="OPERATOR">{t.team.roles.OPERATOR}</option>
                    <option value="VIEWER">{t.team.roles.VIEWER}</option>
                  </select>
                ) : (
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    {t.team.roles[m.role]}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
