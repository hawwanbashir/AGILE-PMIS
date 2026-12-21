"use client";

import { useEffect, useState, type FormEvent } from "react";

type School={id:string;name:string;schoolCode:string;lgaId:string;lga:{name:string}};
type Assessment={id:string;facilityType:string;facilityName:string;conditionRating:string;functional:boolean;quantity:number;observation:string|null;recommendedAction:string|null;estimatedCost:string|null;assessedAt:string;school:{name:string;schoolCode:string;lga:{name:string}};assessedBy:{fullName:string}};
const initial={schoolId:"",facilityType:"CLASSROOM",facilityName:"",conditionRating:"GOOD",functional:"true",quantity:"1",estimatedCost:"",observation:"",recommendedAction:""};

export default function FacilityAssessmentsPage(){
 const [schools,setSchools]=useState<School[]>([]);const [items,setItems]=useState<Assessment[]>([]);const [form,setForm]=useState(initial);const [condition,setCondition]=useState("");
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
 async function load(){
  setLoading(true);setError("");
  try{
   const [s,a]=await Promise.all([fetch("/api/schools"),fetch("/api/facility-assessments"+(condition?"?condition="+encodeURIComponent(condition):""))]);
   const [sd,ad]=await Promise.all([s.json(),a.json()]);
   if(!s.ok||!a.ok)throw new Error(sd.error||ad.error||"Unable to load facility assessment data.");
   setSchools(Array.isArray(sd)?sd:sd.schools??[]);setItems(ad.assessments??[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load facility assessments.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[condition]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setSaving(true);setError("");setMessage("");
  try{
   const response=await fetch("/api/facility-assessments",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,functional:form.functional==="true",quantity:Number(form.quantity),estimatedCost:form.estimatedCost||null})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Facility assessment failed.");
   setMessage("School facility condition assessment recorded.");setForm(initial);await load();
  }catch(e){setError(e instanceof Error?e.message:"Facility assessment failed.");}
  finally{setSaving(false);}
 }
 const field="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
 return <main className="min-h-screen bg-slate-50 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
  <header><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILEMIS · Infrastructure Management</p><h1 className="mt-1 text-3xl font-bold text-slate-900">School Facilities Condition Assessment</h1><p className="mt-2 text-slate-600">Assess classrooms, WASH facilities, power, laboratories, libraries and other school infrastructure.</p></header>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}{message&&<p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
  <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold">Record facility assessment</h2>
   <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    <label className="text-sm font-medium">School *<select className={field} required value={form.schoolId} onChange={e=>setForm({...form,schoolId:e.target.value})}><option value="">Select school</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name} ({s.lga.name})</option>)}</select></label>
    <label className="text-sm font-medium">Facility type *<select className={field} value={form.facilityType} onChange={e=>setForm({...form,facilityType:e.target.value})}>{["CLASSROOM","TOILET","WATER_SUPPLY","ELECTRICITY","LABORATORY","LIBRARY","ADMIN_BLOCK","FENCE","ROOFING","DRAINAGE","OTHER"].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="text-sm font-medium">Facility name / location *<input className={field} required maxLength={200} value={form.facilityName} onChange={e=>setForm({...form,facilityName:e.target.value})} placeholder="e.g. Block A, Classroom 1"/></label>
    <label className="text-sm font-medium">Condition rating *<select className={field} value={form.conditionRating} onChange={e=>setForm({...form,conditionRating:e.target.value})}>{["EXCELLENT","GOOD","FAIR","POOR","CRITICAL"].map(x=><option key={x}>{x}</option>)}</select></label>
    <label className="text-sm font-medium">Functional? *<select className={field} value={form.functional} onChange={e=>setForm({...form,functional:e.target.value})}><option value="true">Yes</option><option value="false">No</option></select></label>
    <label className="text-sm font-medium">Quantity *<input className={field} type="number" min="1" step="1" required value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/></label>
    <label className="text-sm font-medium">Estimated repair cost (₦)<input className={field} type="number" min="0" step="0.01" value={form.estimatedCost} onChange={e=>setForm({...form,estimatedCost:e.target.value})}/></label>
    <label className="text-sm font-medium">Observation<textarea className={field} rows={3} value={form.observation} onChange={e=>setForm({...form,observation:e.target.value})}/></label>
    <label className="text-sm font-medium">Recommended action<textarea className={field} rows={3} value={form.recommendedAction} onChange={e=>setForm({...form,recommendedAction:e.target.value})}/></label>
    <div className="flex items-end"><button disabled={saving||!schools.length} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save assessment"}</button></div>
   </form>
  </section>
  <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Facility assessment register</h2><select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={condition} onChange={e=>setCondition(e.target.value)}><option value="">All conditions</option>{["EXCELLENT","GOOD","FAIR","POOR","CRITICAL"].map(x=><option key={x}>{x}</option>)}</select></div>
   {loading?<p className="py-8 text-center text-slate-500">Loading assessments…</p>:items.length===0?<p className="py-8 text-center text-slate-500">No facility assessments recorded.</p>:
   <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{["School / LGA","Facility","Condition","Functional","Quantity","Estimated repair","Assessed by","Date"].map(x=><th key={x} className="px-3 py-3">{x}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{items.map(i=><tr key={i.id}><td className="px-3 py-3">{i.school.name}<div className="text-xs text-slate-500">{i.school.lga.name}</div></td><td className="px-3 py-3">{i.facilityName}<div className="text-xs text-slate-500">{i.facilityType}</div></td><td className="px-3 py-3">{i.conditionRating}</td><td className="px-3 py-3">{i.functional?"Yes":"No"}</td><td className="px-3 py-3">{i.quantity}</td><td className="px-3 py-3">{i.estimatedCost===null?"—":"₦"+Number(i.estimatedCost).toLocaleString("en-NG",{minimumFractionDigits:2})}</td><td className="px-3 py-3">{i.assessedBy.fullName}</td><td className="px-3 py-3">{new Date(i.assessedAt).toLocaleDateString()}</td></tr>)}</tbody></table></div>}
  </section>
 </div></main>;
}
