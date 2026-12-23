"use client";

import React from "react";
import { ThemeProvider } from "next-themes";
import { I18nProvider } from "@/lib/i18n/context";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <I18nProvider initialLocale="es">{children}</I18nProvider>
    </ThemeProvider>
  );
}
