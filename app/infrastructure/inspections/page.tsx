"use client";

import { useEffect, useState, type FormEvent } from "react";

type Project = { id: string; projectCode: string; title: string; lga: { name: string } };
type Inspection = {
  id: string; inspectionDate: string; progressPercent: number; qualityRating: string;
  safetyCompliant: boolean; materialsQuality: string | null; workmanship: string | null;
  defects: string | null; correctiveActions: string | null; reviewNote: string | null;
  status: string; project: { projectCode: string; title: string; lga: { name: string } };
  inspector: { fullName: string }; reviewer?: { fullName: string } | null;
};
const initial = { projectId: "", inspectionDate: new Date().toISOString().slice(0,10), progressPercent: "0", qualityRating: "GOOD", safetyCompliant: "true", materialsQuality: "", workmanship: "", defects: "", correctiveActions: "" };

export default function InfrastructureInspectionsPage() {
  const [projects,setProjects]=useState<Project[]>([]);
  const [inspections,setInspections]=useState<Inspection[]>([]);
  const [form,setForm]=useState(initial);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [reviewNotes,setReviewNotes]=useState<Record<string,string>>({});

  async function load(){
    setLoading(true);setError("");
    try{
      const [p,i]=await Promise.all([fetch("/api/projects"),fetch("/api/infrastructure/inspections")]);
      const [pd,id]=await Promise.all([p.json(),i.json()]);
      if(!p.ok||!i.ok)throw new Error(pd.error||id.error||"Unable to load inspection data.");
      setProjects(pd.projects??[]);setInspections(id.inspections??[]);
    }catch(e){setError(e instanceof Error?e.message:"Unable to load inspections.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);

  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setSaving(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/infrastructure/inspections",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,progressPercent:Number(form.progressPercent),safetyCompliant:form.safetyCompliant==="true"})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Inspection submission failed.");
      setMessage("Infrastructure inspection submitted for review.");setForm(initial);await load();
    }catch(e){setError(e instanceof Error?e.message:"Inspection submission failed.");}
    finally{setSaving(false);}
  }

  async function review(id:string,status:"VERIFIED"|"REJECTED"){
    setError("");setMessage("");
    try{
      const response=await fetch("/api/infrastructure/inspections/"+id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,reviewNote:reviewNotes[id]??""})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Inspection review failed.");
      setMessage("Inspection "+status.toLowerCase()+".");await load();
    }catch(e){setError(e instanceof Error?e.message:"Inspection review failed.");}
  }

  const field="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
  return <main className="min-h-screen bg-slate-50 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
    <header><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILEMIS · Infrastructure Management</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Infrastructure Inspections</h1><p className="mt-2 text-slate-600">Assess construction quality, workmanship, materials and site safety, and track corrective actions.</p></header>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {message&&<p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Submit site inspection</h2>
      <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">Project *<select className={field} required value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value})}><option value="">Select project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.projectCode} — {p.title} ({p.lga.name})</option>)}</select></label>
        <label className="text-sm font-medium">Inspection date *<input className={field} type="date" required value={form.inspectionDate} onChange={e=>setForm({...form,inspectionDate:e.target.value})}/></label>
        <label className="text-sm font-medium">Observed physical progress (%) *<input className={field} type="number" min="0" max="100" required value={form.progressPercent} onChange={e=>setForm({...form,progressPercent:e.target.value})}/></label>
        <label className="text-sm font-medium">Overall quality rating *<select className={field} value={form.qualityRating} onChange={e=>setForm({...form,qualityRating:e.target.value})}>{["EXCELLENT","GOOD","FAIR","POOR","CRITICAL"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="text-sm font-medium">Site safety compliant? *<select className={field} value={form.safetyCompliant} onChange={e=>setForm({...form,safetyCompliant:e.target.value})}><option value="true">Yes</option><option value="false">No</option></select></label>
        <label className="text-sm font-medium">Materials quality<textarea className={field} rows={2} value={form.materialsQuality} onChange={e=>setForm({...form,materialsQuality:e.target.value})}/></label>
        <label className="text-sm font-medium">Workmanship<textarea className={field} rows={2} value={form.workmanship} onChange={e=>setForm({...form,workmanship:e.target.value})}/></label>
        <label className="text-sm font-medium">Defects / non-compliance<textarea className={field} rows={2} value={form.defects} onChange={e=>setForm({...form,defects:e.target.value})}/></label>
        <label className="text-sm font-medium">Required corrective actions<textarea className={field} rows={2} value={form.correctiveActions} onChange={e=>setForm({...form,correctiveActions:e.target.value})}/></label>
        <div className="flex items-end"><button disabled={saving||projects.length===0} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving?"Submitting…":"Submit inspection"}</button></div>
      </form>
    </section>
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-semibold">Inspection register</h2>
      {loading?<p className="py-8 text-center text-slate-500">Loading inspections…</p>:inspections.length===0?<p className="py-8 text-center text-slate-500">No infrastructure inspections recorded.</p>:
      <div className="space-y-4">{inspections.map(i=><article key={i.id} className="rounded-lg border border-slate-200 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{i.project.projectCode} — {i.project.title}</h3><p className="mt-1 text-xs text-slate-500">{i.project.lga.name} · {new Date(i.inspectionDate).toLocaleDateString()} · Inspector: {i.inspector.fullName}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{i.status}</span></div>
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p><strong>Progress:</strong> {i.progressPercent}%</p><p><strong>Quality:</strong> {i.qualityRating}</p><p><strong>Safety:</strong> {i.safetyCompliant?"Compliant":"Non-compliant"}</p></div>
        {i.materialsQuality&&<p className="mt-2 text-sm"><strong>Materials:</strong> {i.materialsQuality}</p>}{i.workmanship&&<p className="mt-2 text-sm"><strong>Workmanship:</strong> {i.workmanship}</p>}{i.defects&&<p className="mt-2 text-sm"><strong>Defects:</strong> {i.defects}</p>}{i.correctiveActions&&<p className="mt-2 text-sm"><strong>Corrective actions:</strong> {i.correctiveActions}</p>}
        {i.reviewNote&&<p className="mt-2 text-sm text-slate-600"><strong>Review note:</strong> {i.reviewNote}</p>}
        {i.status==="SUBMITTED"&&<div className="mt-4 border-t border-slate-100 pt-3"><label className="block text-xs font-medium text-slate-600">Review feedback<textarea className={field} rows={2} value={reviewNotes[i.id]??""} onChange={e=>setReviewNotes({...reviewNotes,[i.id]:e.target.value})}/></label><div className="mt-2 flex gap-2"><button onClick={()=>void review(i.id,"VERIFIED")} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white">Verify</button><button onClick={()=>void review(i.id,"REJECTED")} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700">Reject</button></div></div>}
      </article>)}</div>}
    </section>
  </div></main>;
}
