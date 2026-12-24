"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Summary = {
  scope: "state" | "assigned_lga";
  metrics: { schools: number | null; projects: number | null; activeProjects: number | null; beneficiaries: number | null; pendingVisits: number | null };
  generatedAt: string;
};
const modules = [
  ["Schools", "/schools", "School registry and population"], ["Projects", "/projects", "Programme delivery and milestones"],
  ["Workplans", "/workplans", "Activities, targets and approvals"], ["Monitoring", "/monitoring", "Visits, findings and follow-up"],
  ["Infrastructure", "/infrastructure", "Construction, inspections and maintenance"], ["M&E indicators", "/indicators", "Results framework and performance"],
  ["Finance", "/finance", "Budget, expenditure and treasury"], ["Procurement", "/procurement", "Requisitions, quotations and contracts"],
  ["Beneficiaries", "/beneficiaries", "Registration and verification"], ["Safeguarding", "/safeguarding", "Restricted case management"],
  ["Reports", "/reports", "Programme reporting and exports"], ["User management", "/users", "Accounts, roles and access"],
];
const display = (value: number | null) => value === null ? "Restricted" : value.toLocaleString();

export default function DashboardClient() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/dashboard/summary", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load dashboard metrics.");
        return data as Summary;
      })
      .then(data => { if (active) setSummary(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load dashboard metrics."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const metrics = summary?.metrics;
  const stats = [
    { label: "Registered schools", value: metrics ? display(metrics.schools) : "—", note: "Permission-scoped school records", tone: "bg-emerald-500" },
    { label: "Programme projects", value: metrics ? display(metrics.projects) : "—", note: "Projects in your access scope", tone: "bg-blue-500" },
    { label: "Ongoing projects", value: metrics ? display(metrics.activeProjects) : "—", note: "Currently marked ongoing", tone: "bg-violet-500" },
    { label: "Beneficiaries", value: metrics ? display(metrics.beneficiaries) : "—", note: "Count only; no personal data", tone: "bg-orange-500" },
  ];

  return <main className="min-h-screen bg-slate-50 p-4 md:p-7"><div className="mx-auto max-w-[1500px] space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-[.18em] text-emerald-700">AGILEMIS · Zamfara State</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 md:text-4xl">Programme overview</h1><p className="mt-2 text-slate-600">A central view of programme delivery, results and operational activity.</p></div><div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600"><span className="font-semibold text-slate-900">Data scope</span><br/>{summary?.scope === "assigned_lga" ? "Assigned LGA" : "State-wide (based on permissions)"}</div></div>
    <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-[#092b4b] via-[#0b4560] to-emerald-700 p-6 text-white shadow-sm md:p-8"><p className="text-sm font-semibold text-emerald-200">PROGRAMME MANAGEMENT INFORMATION SYSTEM</p><h2 className="mt-2 text-2xl font-bold md:text-3xl">Welcome to AGILEMIS</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-blue-50 md:text-base">Coordinate programme implementation, monitor results, manage resources and strengthen accountability across Zamfara State.</p></section>
    {error && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Dashboard metrics could not be loaded: {error}. Module access remains available below.</div>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map(s=><article key={s.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><p className="text-sm font-semibold text-slate-600">{s.label}</p><span className={`h-2.5 w-2.5 rounded-full ${s.tone}`}/></div><p className="mt-4 text-3xl font-bold text-slate-950">{loading ? "…" : s.value}</p><p className="mt-1 text-xs text-slate-500">{s.note}</p></article>)}</section>
    <section className="grid gap-5 xl:grid-cols-[1.5fr_1fr]"><article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold text-slate-900">Operational overview</h2><p className="mt-1 text-sm text-slate-500">Live indicators will be added as approved M&E observation and workplan aggregation endpoints are integrated.</p><div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-500">Pending monitoring visits</p><p className="mt-2 text-2xl font-bold text-slate-900">{loading ? "…" : metrics ? display(metrics.pendingVisits) : "—"}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-500">Dashboard data refreshed</p><p className="mt-2 text-sm font-semibold text-slate-900">{summary ? new Date(summary.generatedAt).toLocaleString() : "Awaiting data"}</p></div></div></article>
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold text-slate-900">Quick access</h2><p className="mt-1 text-sm text-slate-500">Open a programme workspace.</p><div className="mt-4 grid grid-cols-2 gap-3">{[["Schools","/schools"],["Projects","/projects"],["M&E indicators","/indicators"],["Monitoring","/monitoring"]].map(([label,href])=><Link key={href} href={href} className="rounded-xl border border-slate-200 p-3 text-sm font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50">{label}<span className="mt-2 block text-emerald-700">Open →</span></Link>)}</div></article></section>
    <section><div className="mb-4"><h2 className="text-xl font-bold text-slate-900">Programme modules</h2><p className="mt-1 text-sm text-slate-500">Access programme workspaces. Each module enforces its own role and LGA permissions.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{modules.map(([name,href,desc],i)=><Link key={href} href={href} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md"><div className="flex items-center justify-between"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-sm font-bold text-emerald-800">{String(i+1).padStart(2,"0")}</span><span className="text-slate-400 transition group-hover:translate-x-1 group-hover:text-emerald-700">→</span></div><h3 className="mt-4 font-bold text-slate-900">{name}</h3><p className="mt-1 text-sm text-slate-500">{desc}</p></Link>)}</div></section>
    <p className="border-t border-slate-200 pt-4 text-xs text-slate-500">AGILEMIS · Zamfara State · Metrics are read from live records and scoped to the signed-in user's permissions.</p>
  </div></main>;
}
