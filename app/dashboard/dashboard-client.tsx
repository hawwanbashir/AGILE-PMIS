"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Summary = {
  scope: "state" | "assigned_lga";
  metrics: { schools: number | null; projects: number | null; activeProjects: number | null; beneficiaries: number | null; pendingVisits: number | null };
  projectStatusCounts: Partial<Record<"PLANNED" | "NOT_STARTED" | "ONGOING" | "ON_HOLD" | "COMPLETED" | "CANCELLED", number>>;
  lgaBreakdown: Array<{ name: string; schools: number | null; projects: number | null }>;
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
  ["Open programme reports", "Verified school and programme reporting", "/school-assets/reports", "▧"],
] as const;

export default function DashboardClient() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/dashboard/summary", { cache: "no-store" })
      .then(async response => {
        const responseText = await response.text();
        let data: unknown = null;
        if (responseText.trim()) {
          try {
            data = JSON.parse(responseText);
          } catch {
            throw new Error(`Dashboard service returned an invalid response (HTTP ${response.status}). Please check the staging API deployment and server logs.`);
          }
        } else {
          throw new Error(`Dashboard service returned an empty response (HTTP ${response.status}). Please check the staging API deployment and server logs.`);
        }
        if (!response.ok) {
          const message = data && typeof data === "object" && "error" in data && typeof data.error === "string"
            ? ("diagnostic" in data && typeof data.diagnostic === "string" ? `${data.error} Details: ${data.diagnostic}` : data.error)
            : `Unable to load dashboard metrics (HTTP ${response.status}).`;
          throw new Error(message);
        }
        if (!data || typeof data !== "object" || !("metrics" in data)) {
          throw new Error("Dashboard service response is missing programme metrics.");
        }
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
          <div className="project-summary"><div className="project-ring"><strong>{loading ? "…" : fmt(metrics?.projects)}</strong><small>Projects</small></div><div className="project-legend">{(["ONGOING","COMPLETED","PLANNED","NOT_STARTED","ON_HOLD","CANCELLED"] as const).map(status=><div key={status}><i className={status === "ONGOING" ? "legend-green" : status === "COMPLETED" ? "legend-blue" : "legend-muted"}/>{status.replaceAll("_"," ")} <b>{loading ? "…" : fmt(summary?.projectStatusCounts?.[status] ?? 0)}</b></div>)}</div></div>
        </article>
        <article className="dashboard-panel actions-panel">
          <div className="panel-heading"><div><h2>Programme Workspaces</h2><p>Continue operational activities</p></div><span className="action-count">↗</span></div>
          <div className="workspace-list">{shortcuts.map(([title,desc,href,icon])=><Link href={href} key={href}><span className="workspace-icon">{icon}</span><span><b>{title}</b><small>{desc}</small></span><i>›</i></Link>)}</div>
        </article>
        <article className="dashboard-panel lga-panel">
          <div className="panel-heading"><div><h2>Performance by LGA</h2><p>School and project delivery by local government area</p></div><Link href="/school-assets/reports">View reports →</Link></div>
          <div className="lga-table-wrap">{loading ? <p className="lga-loading">Loading LGA register…</p> : summary?.lgaBreakdown?.length ? <table className="lga-table"><thead><tr><th>Local Government Area</th>{summary.lgaBreakdown.some(row=>row.schools !== null) && <th>Schools</th>}{summary.lgaBreakdown.some(row=>row.projects !== null) && <th>Projects</th>}</tr></thead><tbody>{summary.lgaBreakdown.map(row=><tr key={row.name}><td>{row.name}</td>{row.schools !== null && <td>{fmt(row.schools)}</td>}{row.projects !== null && <td>{fmt(row.projects)}</td>}</tr>)}</tbody></table> : <div className="lga-empty"><b>No LGA records are available in your access scope.</b><small>When records are registered, this table will update automatically.</small></div>}</div>
        </article>
      </section>
      <footer className="dashboard-footer">AGILEMIS · Zamfara State <span>Data scope: {summary?.scope === "assigned_lga" ? "Assigned LGA" : "Based on your permissions"} · Last refreshed: {summary ? new Date(summary.generatedAt).toLocaleString() : "Awaiting data"}</span></footer>
    </main>
  );
}
