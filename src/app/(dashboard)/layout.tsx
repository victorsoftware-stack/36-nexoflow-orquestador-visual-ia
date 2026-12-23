import React from "react";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={{ name: ctx.user.name, email: ctx.user.email }}
        team={{ name: ctx.team.name, role: ctx.team.role }}
      />
      <div className="flex-1 flex flex-col">{children}</div>
    </div>
  );
}
