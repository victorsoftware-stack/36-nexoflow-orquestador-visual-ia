"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Workflow,
  LayoutTemplate,
  History,
  KeyRound,
  Users,
  Sun,
  Moon,
  Languages,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/context";

interface NavbarProps {
  user?: {
    name: string;
    email: string;
  } | null;
  team?: {
    name: string;
    role: string;
  } | null;
}

export function Navbar({ user, team }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { locale, setLocale, t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/workflows", label: t.nav.workflows, icon: Workflow },
    { href: "/templates", label: t.nav.templates, icon: LayoutTemplate },
    { href: "/runs", label: t.nav.runs, icon: History },
    { href: "/vault", label: t.nav.vault, icon: KeyRound },
    { href: "/team", label: t.nav.team, icon: Users },
  ];

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-3 sm:px-5">
        {/* Brand */}
        <div className="flex items-center gap-6">
          <Link
            href={user ? "/workflows" : "/"}
            className="flex items-center gap-2.5 font-bold tracking-tight text-slate-900 dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500 text-white shadow-sm">
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="5" cy="12" r="2.5" />
                <circle cx="19" cy="6" r="2.5" />
                <circle cx="19" cy="18" r="2.5" />
                <path d="M7.5 11L16.5 7M7.5 13L16.5 17" />
              </svg>
            </span>
            <span className="text-base">{t.brand}</span>
          </Link>

          {user && (
            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Language Toggle */}
          <button
            type="button"
            onClick={() => setLocale(locale === "es" ? "en" : "es")}
            aria-label={t.lang.label}
            data-testid="locale-toggle"
            className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
          >
            <Languages className="h-3.5 w-3.5 text-indigo-500" />
            <span>{locale.toUpperCase()}</span>
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
            aria-label={t.theme.toggle}
            data-testid="theme-toggle"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
          >
            <Sun className="h-4 w-4 hidden dark:block text-amber-400" />
            <Moon className="h-4 w-4 block dark:hidden text-indigo-600" />
          </button>

          {user ? (
            <>
              <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
                <div className="text-right leading-tight">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {user.name}
                  </p>
                  {team && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {team.name} ·{" "}
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        {team.role}
                      </span>
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title={t.nav.logout}
                className="hidden md:flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                aria-label="Menu"
                className="flex md:hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {mobileOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Menu className="h-4 w-4" />
                )}
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.nav.login}
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
              >
                {t.nav.register}
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Drawer */}
      {user && mobileOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-3 space-y-1">
          {team && (
            <div className="px-3 py-2 mb-1 rounded-lg bg-slate-50 dark:bg-slate-900 text-xs">
              <span className="font-semibold">{user.name}</span> · {team.name} (
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                {team.role}
              </span>
              )
            </div>
          )}
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "text-slate-700 dark:text-slate-300"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-rose-600 dark:text-rose-400"
          >
            <LogOut className="h-4 w-4" />
            <span>{t.nav.logout}</span>
          </button>
        </div>
      )}
    </header>
  );
}
