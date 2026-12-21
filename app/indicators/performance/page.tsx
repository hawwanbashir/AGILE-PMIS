"use client";

import { useEffect, useState } from "react";

type Row = {
  indicatorId:string; indicatorCode:string; indicatorName:string; unit:string;
  lgaName:string|null; targetValue:number; verifiedValue:number;
  verifiedCount:number; pendingCount:number; rejectedCount:number;
  achievementPercent:number|null; variance:number; status:string;
};
type Lga={id:string;name:string};
type Report={performance:Row[];summary:{indicators:number;onTarget:number;belowTarget:number;verifiedObservations:number;pendingObservations:number;rejectedObservations:number}};
export default function IndicatorPerformancePage(){
  const [year,setYear]=useState(String(new Date().getFullYear()));
  const [lgaId,setLgaId]=useState("");
  const [lgas,setLgas]=useState<Lga[]>([]);
  const [report,setReport]=useState<Report|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  async function load(){
    setLoading(true);setError("");
    try{
      const query=new URLSearchParams({fiscalYear:year});
      if(lgaId)query.set("lgaId",lgaId);
      const response=await fetch("/api/indicator-performance?"+query.toString(),{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Unable to load performance report.");
      setReport(data);
    }catch(e){setError(e instanceof Error?e.message:"Unable to load performance report.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{fetch("/api/lgas").then(r=>r.json()).then(d=>setLgas(Array.isArray(d)?d:d.lgas||[])).catch(()=>setLgas([]));},[]);
  useEffect(()=>{void load();},[year,lgaId]);
  const fmt=(n:number)=>new Intl.NumberFormat().format(Number(n)||0);
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
    <header><p className="text-sm font-semibold uppercase tracking-wide text-blue-700">AGILEMIS · Monitoring & Evaluation</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Indicator performance</h1><p className="mt-2 text-slate-600">Target achievement is calculated from verified observations only. Pending and rejected submissions are reported separately.</p></header>
    <section className="flex flex-wrap items-end gap-4 rounded-xl border bg-white p-5">
      <label className="text-sm font-medium">Fiscal year<input type="number" min="2000" max="2200" value={year} onChange={e=>setYear(e.target.value)} className="mt-1 block rounded-lg border px-3 py-2"/></label>
      <label className="text-sm font-medium">LGA (state-wide users)<select value={lgaId} onChange={e=>setLgaId(e.target.value)} className="mt-1 block min-w-56 rounded-lg border bg-white px-3 py-2"><option value="">All accessible scope</option>{lgas.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <button onClick={()=>void load()} disabled={loading} className="rounded-lg bg-blue-800 px-4 py-2 font-semibold text-white disabled:opacity-50">{loading?"Loading…":"Refresh report"}</button>
    </section>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {report&&<>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Indicators",report.summary.indicators],
          ["On target",report.summary.onTarget],
          ["Below target",report.summary.belowTarget],
          ["Verified observations",report.summary.verifiedObservations],
          ["Pending verification",report.summary.pendingObservations],
          ["Rejected observations",report.summary.rejectedObservations]
        ].map(([label,value])=><article key={label} className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{fmt(Number(value))}</p></article>)}
      </section>
      <section className="overflow-x-auto rounded-xl border bg-white p-5">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">Target achievement · {year}</h2><span className="text-xs text-slate-500">Verified values only</span></div>
        {report.performance.length===0?<p className="py-8 text-center text-slate-500">No active indicator targets were found for this year and scope.</p>:
        <table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{["Indicator","LGA / Scope","Target","Verified","Achievement","Variance","Status","Verification"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{report.performance.map(row=><tr key={row.indicatorId+":"+(row.lgaName||"state")}><td className="p-3"><span className="font-semibold">{row.indicatorCode}</span><p className="text-slate-500">{row.indicatorName}</p></td><td className="p-3">{row.lgaName||"State-wide"}</td><td className="p-3">{fmt(row.targetValue)} {row.unit}</td><td className="p-3">{fmt(row.verifiedValue)}</td><td className="p-3">{row.achievementPercent===null?"—":row.achievementPercent+"%"}</td><td className="p-3">{fmt(row.variance)}</td><td className="p-3"><span className={row.status==="ON_TARGET"?"font-semibold text-emerald-700":"font-semibold text-amber-700"}>{row.status==="ON_TARGET"?"On target":"Below target"}</span></td><td className="p-3"><span className="text-emerald-700">{row.verifiedCount} verified</span><p className="text-slate-500">{row.pendingCount} pending · {row.rejectedCount} rejected</p></td></tr>)}</tbody></table>}
      </section>
    </>}
  </main>;
}
