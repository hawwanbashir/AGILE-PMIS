"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Summary = {
  scope: "state" | "assigned_lga";
  metrics: { schools: number | null; projects: number | null; activeProjects: number | null; beneficiaries: number | null; pendingVisits: number | null };
  generatedAt: string;
};
const fmt = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString();
const cards = [
  { key: "schools", label: "Registered Schools", icon: "⌂", tone: "green", note: "Schools in your permission scope" },
  { key: "projects", label: "Programme Projects", icon: "▱", tone: "blue", note: "Projects in your access scope" },
  { key: "activeProjects", label: "Ongoing Projects", icon: "♧", tone: "purple", note: "Currently marked ongoing" },
  { key: "beneficiaries", label: "Beneficiaries", icon: "♙", tone: "green", note: "Aggregate count only" },
] as const;
const shortcuts = [
  ["Review monitoring visits", "Monitoring submissions and follow-up", "/monitoring", "⌁"],
  ["Review infrastructure", "Construction, inspections and maintenance", "/infrastructure", "▥"],
  ["Manage programme workplans", "Activities, targets and approvals", "/workplans", "▤"],
  ["Open programme reports", "Verified programme and M&E reporting", "/reports", "▧"],
] as const;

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
  return (
    <main className="programme-dashboard">
      <div className="dashboard-heading">
        <div><p className="eyebrow">AGILEMIS · ZAMFARA STATE</p><h1>Programme Overview</h1><p>Real-time overview of programme implementation, performance and results.</p></div>
        <div className="dashboard-period"><span>▣</span><div><small>Reporting period</small><b>Live programme records</b></div></div>
      </div>
      <section className="welcome-banner">
        <div className="welcome-emblem" aria-hidden="true">✦</div>
        <div><p>AGILE PROGRAMME · ZAMFARA STATE</p><h2>Welcome to AGILEMIS</h2><span>Coordinate programme implementation, monitor results and strengthen accountability across Zamfara State.</span></div>
        <div className="welcome-landscape" aria-hidden="true"><span/><span/><span/></div>
      </section>
      {error && <div role="alert" className="dashboard-error">Dashboard metrics could not be loaded: {error}</div>}
      <section className="dashboard-kpis" aria-label="Programme summary">
        {cards.map(card => <article className={`kpi-card kpi-${card.tone}`} key={card.key}>
          <div className="kpi-icon">{card.icon}</div><div className="kpi-copy"><p>{card.label}</p><strong>{loading ? "…" : fmt(metrics?.[card.key])}</strong><small>{card.note}</small></div>
        </article>)}
      </section>
      <section className="dashboard-panels">
        <article className="dashboard-panel trend-panel">
          <div className="panel-heading"><div><h2>Programme Performance Trend</h2><p>Monthly implementation progress from verified M&E records</p></div><span className="panel-icon">⌁</span></div>
          <div className="chart-empty"><div className="chart-grid"><span/><span/><span/><span/></div><div className="chart-empty-message"><b>Performance trend awaiting verified data</b><small>Monthly progress will appear here when approved indicator observations are available.</small><Link href="/indicators/performance">Open M&E performance →</Link></div></div>
        </article>
        <article className="dashboard-panel project-panel">
          <div className="panel-heading"><div><h2>Project Status</h2><p>Current project register</p></div><span className="panel-icon">◉</span></div>
          <div className="project-summary"><div className="project-ring"><strong>{loading ? "…" : fmt(metrics?.projects)}</strong><small>Projects</small></div><div className="project-legend"><div><i className="legend-green"/>Total registered <b>{loading ? "…" : fmt(metrics?.projects)}</b></div><div><i className="legend-blue"/>Ongoing <b>{loading ? "…" : fmt(metrics?.activeProjects)}</b></div><small>Other status categories are shown after status-level aggregation is enabled.</small></div></div>
        </article>
        <article className="dashboard-panel actions-panel">
          <div className="panel-heading"><div><h2>Programme Workspaces</h2><p>Continue operational activities</p></div><span className="action-count">↗</span></div>
          <div className="workspace-list">{shortcuts.map(([title,desc,href,icon])=><Link href={href} key={href}><span className="workspace-icon">{icon}</span><span><b>{title}</b><small>{desc}</small></span><i>›</i></Link>)}</div>
        </article>
        <article className="dashboard-panel lga-panel">
          <div className="panel-heading"><div><h2>Performance by LGA</h2><p>School and project delivery by local government area</p></div><Link href="/reports">View reports →</Link></div>
          <div className="lga-empty"><span>⌖</span><b>LGA performance breakdown</b><small>Verified LGA-level indicators and project progress will be displayed here when the reporting aggregation is available.</small><Link href="/reports">Open programme reports</Link></div>
        </article>
      </section>
      <footer className="dashboard-footer">AGILEMIS · Zamfara State <span>Data scope: {summary?.scope === "assigned_lga" ? "Assigned LGA" : "Based on your permissions"} · Last refreshed: {summary ? new Date(summary.generatedAt).toLocaleString() : "Awaiting data"}</span></footer>
    </main>
  );
}
