import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import {
  Workflow,
  ShieldCheck,
  Sparkles,
  Users,
  Cpu,
  KeyRound,
} from "lucide-react";

export default async function HomePage() {
  const ctx = await getAuthContext();
  if (ctx) {
    redirect("/workflows");
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto max-w-6xl w-full px-4 py-12 sm:py-20">
        <div className="text-center max-w-3xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 px-3.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Open Source · Neon Serverless · Google Gemini + Mock IA</span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Orquesta flujos visuales de{" "}
            <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 bg-clip-text text-transparent">
              Inteligencia Artificial
            </span>{" "}
            con tu equipo
          </h1>

          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300">
            Diseña grafos DAG con 13 nodos especializados, ejecuta con streaming
            en tiempo real, inspecciona cada traza paso a paso y protege tus API
            Keys en una bóveda BYOK cifrada con AES-256-GCM.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/register"
              className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-500 transition-all"
            >
              Crear cuenta gratis
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 px-6 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-400 transition-all"
            >
              Iniciar sesión (Demo)
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Workflow,
              title: "13 Nodos Visuales + React Flow",
              desc: "Disparadores (Manual, Formulario, Webhook), IA (LLM, Extractor Zod, Router, Resumidor), Lógica declarativa y Acciones HTTP/Markdown.",
            },
            {
              icon: Cpu,
              title: "Motor DAG Seguro + Streaming SSE",
              desc: "Detección obligatoria de ciclos, interpolación {{node.output}}, ramas condicionales sin eval() y trazas en vivo.",
            },
            {
              icon: KeyRound,
              title: "Bóveda BYOK (AES-256-GCM)",
              desc: "Cada usuario cifra sus propias API Keys de Google Gemini en Neon; nunca se exponen al cliente ni en logs.",
            },
            {
              icon: Users,
              title: "Equipos y RBAC (4 Roles)",
              desc: "Flujos privados o compartidos con control estricto de permisos para ADMIN, EDITOR, OPERATOR y VIEWER.",
            },
            {
              icon: ShieldCheck,
              title: "OWASP Top 10 + Seguridad IA",
              desc: "Protección anti-SSRF en nodos HTTP, anti-RCE, anti-XSS en Markdown, rate limiting y consultas parametrizadas.",
            },
            {
              icon: Sparkles,
              title: "Modo Mock 100% Gratuito",
              desc: "Prueba las 3 plantillas prearmadas y depura cada nodo al instante sin consumir cuotas ni exponer llaves.",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/80 p-5 shadow-sm backdrop-blur-sm"
              >
                <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  {card.title}
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {card.desc}
                </p>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
