"use client";

import { useEffect, useState, type FormEvent } from "react";

type School={id:string;name:string;schoolCode:string;lgaId:string};
type Asset={id:string;assetCode:string;assetName:string;schoolId:string};
type Project={id:string;projectCode:string;title:string;lga:{name:string}};
type RequestItem={id:string;requestCode:string;issueCategory:string;description:string;priority:string;status:string;estimatedCost:string|null;actualCost:string|null;scheduledDate:string|null;resolutionNotes:string|null;school:{name:string;lga:{name:string}};asset:{assetCode:string;assetName:string}|null;project:{projectCode:string;title:string}|null;requestedBy:{fullName:string};assignedTo:{fullName:string}|null};
const initial={schoolId:"",assetId:"",projectId:"",issueCategory:"",description:"",priority:"MEDIUM",estimatedCost:""};

export default function InfrastructureMaintenancePage(){
 const [schools,setSchools]=useState<School[]>([]);const [assets,setAssets]=useState<Asset[]>([]);const [projects,setProjects]=useState<Project[]>([]);const [requests,setRequests]=useState<RequestItem[]>([]);
 const [form,setForm]=useState(initial);const [notes,setNotes]=useState<Record<string,string>>({});const [status,setStatus]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
 async function load(){
  setLoading(true);setError("");
  try{
   const [s,a,p,m]=await Promise.all([fetch("/api/schools"),fetch("/api/school-assets"),fetch("/api/projects"),fetch("/api/infrastructure/maintenance")]);
   const [sd,ad,pd,md]=await Promise.all([s.json(),a.json(),p.json(),m.json()]);
   if(!s.ok||!a.ok||!p.ok||!m.ok)throw new Error(sd.error||ad.error||pd.error||md.error||"Unable to load maintenance records.");
   setSchools(Array.isArray(sd)?sd:sd.schools??[]);setAssets(Array.isArray(ad)?ad:ad.assets??[]);setProjects(pd.projects??[]);setRequests(md.requests??[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load maintenance records.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setSaving(true);setError("");setMessage("");
  try{
   const response=await fetch("/api/infrastructure/maintenance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,assetId:form.assetId||null,projectId:form.projectId||null,estimatedCost:form.estimatedCost||null})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Maintenance request failed.");
   setMessage("Maintenance request registered.");setForm(initial);await load();
  }catch(e){setError(e instanceof Error?e.message:"Maintenance request failed.");}
  finally{setSaving(false);}
 }
 async function update(item:RequestItem){
  setError("");setMessage("");
  try{
   const response=await fetch("/api/infrastructure/maintenance/"+item.id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:status[item.id]||item.status,resolutionNotes:notes[item.id]??item.resolutionNotes??undefined})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Maintenance update failed.");
   setMessage("Maintenance request updated.");await load();
  }catch(e){setError(e instanceof Error?e.message:"Maintenance update failed.");}
 }
 const field="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
 const schoolAssets=assets.filter(a=>a.schoolId===form.schoolId);
 const schoolProjects=projects.filter(p=>{const school=schools.find(s=>s.id===form.schoolId);return !school||p.lga?.name===undefined||p.lga.name===schools.find(s=>s.id===form.schoolId)?.lgaId||true;});
 return <main className="min-h-screen bg-slate-50 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
  <header><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILEMIS · Infrastructure Management</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Maintenance & Repair Management</h1><p className="mt-2 text-slate-600">Register facility and asset faults, prioritize repairs, assign responsibility and record resolution.</p></header>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{message&&<p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
  <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold">Create maintenance request</h2>
   <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    <label className="text-sm font-medium">School *<select className={field} required value={form.schoolId} onChange={e=>setForm({...form,schoolId:e.target.value,assetId:""})}><option value="">Select school</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name} ({s.schoolCode})</option>)}</select></label>
    <label className="text-sm font-medium">Affected asset (optional)<select className={field} value={form.assetId} onChange={e=>setForm({...form,assetId:e.target.value})}><option value="">General facility issue</option>{schoolAssets.map(a=><option key={a.id} value={a.id}>{a.assetCode} — {a.assetName}</option>)}</select></label>
    <label className="text-sm font-medium">Related project (optional)<select className={field} value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value})}><option value="">No linked project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.projectCode} — {p.title}</option>)}</select></label>
    <label className="text-sm font-medium">Issue category *<input className={field} required maxLength={120} value={form.issueCategory} onChange={e=>setForm({...form,issueCategory:e.target.value})} placeholder="e.g. Roofing, water supply, electrical"/></label>
    <label className="text-sm font-medium">Priority *<select className={field} value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{["LOW","MEDIUM","HIGH","URGENT"].map(p=><option key={p}>{p}</option>)}</select></label>
    <label className="text-sm font-medium">Estimated cost (₦)<input className={field} type="number" min="0" step="0.01" value={form.estimatedCost} onChange={e=>setForm({...form,estimatedCost:e.target.value})}/></label>
    <label className="text-sm font-medium md:col-span-2 lg:col-span-3">Problem description *<textarea className={field} required rows={3} maxLength={10000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
    <div className="flex items-end"><button disabled={saving||!schools.length} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Submit maintenance request"}</button></div>
   </form>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-semibold">Maintenance register</h2>
   {loading?<p className="py-8 text-center text-slate-500">Loading requests…</p>:requests.length===0?<p className="py-8 text-center text-slate-500">No maintenance requests recorded.</p>:
   <div className="space-y-4">{requests.map(item=><article key={item.id} className="rounded-lg border border-slate-200 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{item.requestCode} · {item.issueCategory}</h3><p className="mt-1 text-xs text-slate-500">{item.school.name} · {item.school.lga.name} · Requested by {item.requestedBy.fullName}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{item.priority} / {item.status}</span></div>
    <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{item.description}</p>
    {item.asset&&<p className="mt-2 text-sm"><strong>Asset:</strong> {item.asset.assetCode} — {item.asset.assetName}</p>}{item.project&&<p className="mt-1 text-sm"><strong>Project:</strong> {item.project.projectCode} — {item.project.title}</p>}
    {item.assignedTo&&<p className="mt-1 text-sm"><strong>Assigned to:</strong> {item.assignedTo.fullName}</p>}
    {!["COMPLETED","REJECTED","CANCELLED"].includes(item.status)&&<div className="mt-4 grid gap-3 border-t border-slate-100 pt-3 md:grid-cols-3">
     <label className="text-xs font-medium text-slate-600">Update status<select className={field} value={status[item.id]??item.status} onChange={e=>setStatus({...status,[item.id]:e.target.value})}>{["OPEN","TRIAGED","APPROVED","IN_PROGRESS","COMPLETED","REJECTED","CANCELLED"].map(s=><option key={s}>{s}</option>)}</select></label>
     <label className="text-xs font-medium text-slate-600 md:col-span-2">Resolution notes (required to complete)<input className={field} value={notes[item.id]??item.resolutionNotes??""} onChange={e=>setNotes({...notes,[item.id]:e.target.value})}/></label>
     <div><button onClick={()=>void update(item)} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white">Save update</button></div>
    </div>}
    {item.resolutionNotes&&<p className="mt-2 text-sm text-slate-600"><strong>Resolution:</strong> {item.resolutionNotes}</p>}
   </article>)}</div>}
  </section>
 </div></main>;
}
