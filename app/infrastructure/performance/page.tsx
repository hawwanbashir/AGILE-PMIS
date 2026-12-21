"use client";

import { useEffect, useState } from "react";

type Report = {
  generatedAt: string;
  summary: { totalProjects:number; projectsWithProgress:number; averageLatestProgress:number; progressUpdates:number; inspections:number; facilityAssessments:number; nonFunctionalFacilities:number; maintenanceRequests:number; maintenanceEstimatedCost:string; maintenanceActualCost:string };
  projectStatuses: {status:string;count:number}[];
  inspectionStatuses: {status:string;count:number}[];
  facilityConditions: {condition:string;count:number}[];\n  maintenanceStatuses: {status:string;count:number}[];\n  maintenancePriorities: {priority:string;count:number}[];
  projects: {id:string;projectCode:string;title:string;status:string;lga:string;approvedBudget:string|null;contractAmount:string|null;latestProgress:{reportDate:string;progressPercent:number;expenditureToDate:string|null}|null;latestInspection:{inspectionDate:string;progressPercent:number;qualityRating:string;safetyCompliant:boolean;status:string}|null}[];
};

export default function InfrastructurePerformancePage() {
  const [report,setReport]=useState<Report|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  async function load() {
    setLoading(true);setError("");
    try {
      const response=await fetch("/api/infrastructure/performance",{cache:"no-store"});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Unable to load report.");
      setReport(data);
    } catch(e) { setError(e instanceof Error?e.message:"Unable to load report."); }
    finally { setLoading(false); }
  }
  useEffect(()=>{void load();},[]);
  const money=(value:string|null)=>value===null?"—":new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:2}).format(Number(value));
  const date=(value:string)=>new Date(value).toLocaleDateString("en-GB");
  const card="rounded-xl border border-slate-200 bg-white p-4 shadow-sm";
  return <main className="min-h-screen bg-slate-50 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILEMIS · Infrastructure Management</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Infrastructure Performance Reporting</h1><p className="mt-2 text-slate-600">Consolidated view of project progress, site inspections and school facility conditions.</p></div><button onClick={()=>void load()} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Refresh report</button></header>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {loading&&!report&&<p className="rounded-lg bg-white p-5 text-slate-600">Generating report…</p>}
    {report&&<>
      <p className="text-xs text-slate-500">Generated {date(report.generatedAt)} · Missing reports are not treated as zero progress.</p>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Projects",report.summary.totalProjects],["Projects with progress reports",report.summary.projectsWithProgress],["Average latest reported progress",report.summary.averageLatestProgress+"%"],["Progress updates",report.summary.progressUpdates],["Site inspections",report.summary.inspections],["Facility assessments",report.summary.facilityAssessments],["Non-functional facilities",report.summary.nonFunctionalFacilities],["Maintenance requests",report.summary.maintenanceRequests],["Estimated maintenance cost",money(report.summary.maintenanceEstimatedCost)],["Actual maintenance cost",money(report.summary.maintenanceActualCost)]].map(([label,value])=><article key={String(label)} className={card}><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p></article>)}
      </section>
      <section className="grid gap-4 lg:grid-cols-3">
        <article className={card}><h2 className="font-semibold">Project status</h2>{report.projectStatuses.length?report.projectStatuses.map(x=><div key={x.status} className="mt-3 flex justify-between text-sm"><span>{x.status.replaceAll("_"," ")}</span><strong>{x.count}</strong></div>):<p className="mt-3 text-sm text-slate-500">No project records.</p>}</article>
        <article className={card}><h2 className="font-semibold">Inspection status</h2>{report.inspectionStatuses.length?report.inspectionStatuses.map(x=><div key={x.status} className="mt-3 flex justify-between text-sm"><span>{x.status}</span><strong>{x.count}</strong></div>):<p className="mt-3 text-sm text-slate-500">No inspection records.</p>}</article>
        <article className={card}><h2 className="font-semibold">Facility condition</h2>{report.facilityConditions.length?report.facilityConditions.map(x=><div key={x.condition} className="mt-3 flex justify-between text-sm"><span>{x.condition}</span><strong>{x.count}</strong></div>):<p className="mt-3 text-sm text-slate-500">No facility assessments.</p>}</article>
      </section>
      <section className={card}><h2 className="mb-3 text-lg font-semibold">Project performance register</h2><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Project</th><th className="p-3">LGA</th><th className="p-3">Status</th><th className="p-3">Latest progress</th><th className="p-3">Latest inspection</th><th className="p-3">Approved budget</th><th className="p-3">Contract amount</th></tr></thead><tbody>{report.projects.map(p=><tr key={p.id} className="border-b last:border-0"><td className="p-3"><strong>{p.projectCode}</strong><p className="text-xs text-slate-500">{p.title}</p></td><td className="p-3">{p.lga}</td><td className="p-3">{p.status.replaceAll("_"," ")}</td><td className="p-3">{p.latestProgress?p.latestProgress.progressPercent+"% · "+date(p.latestProgress.reportDate):"Not reported"}</td><td className="p-3">{p.latestInspection?p.latestInspection.qualityRating+" · "+(p.latestInspection.safetyCompliant?"Safety compliant":"Safety issue"):"Not inspected"}</td><td className="p-3">{money(p.approvedBudget)}</td><td className="p-3">{money(p.contractAmount)}</td></tr>)}</tbody></table></div></section>
    </>}
  </div></main>;
}
