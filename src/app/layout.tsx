import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "NexoFlow — Visual AI Workflow Orchestrator",
  description:
    "Orquestador visual colaborativo de flujos de trabajo con IA, motor DAG seguro, Google Gemini BYOK y modo Mock gratuito.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen antialiased nexoflow-bg text-slate-900 dark:text-slate-100">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
