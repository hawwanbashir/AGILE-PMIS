"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

type Lga = { id: string; name: string };
type Beneficiary = { id: string; beneficiaryCode: string; firstName: string; middleName?: string|null; lastName: string; gender: string; phone?: string|null; interventionType: string; registrationStatus: string; lgaId: string; lgaName: string; householdCode?: string|null; community?: string|null };
type Household = { id: string; householdCode: string; headName: string; householdSize: number; lgaId: string; lgaName: string; beneficiaryCount: number; community?: string|null };
type Verification = { id: string; beneficiaryCode: string; firstName: string; lastName: string; status: string; verificationType: string; officerName: string; createdAt: string };
type Support = { id: string; beneficiaryCode: string; firstName: string; lastName: string; supportType: string; amount?: string|number|null; quantity?: number|null; status: string; referenceNumber?: string|null; distributionDate?: string|null; createdAt: string };
type Tab = "beneficiaries"|"households"|"verification"|"support";
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
const button = "rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const tabs: {id:Tab;label:string}[] = [{id:"beneficiaries",label:"Beneficiaries"},{id:"households",label:"Households"},{id:"verification",label:"Verification"},{id:"support",label:"Cash & in-kind support"}];

export default function BeneficiariesPage() {
 const [tab,setTab]=useState<Tab>("beneficiaries");
 const [lgas,setLgas]=useState<Lga[]>([]);
 const [beneficiaries,setBeneficiaries]=useState<Beneficiary[]>([]);
 const [households,setHouseholds]=useState<Household[]>([]);
 const [verifications,setVerifications]=useState<Verification[]>([]);
 const [support,setSupport]=useState<Support[]>([]);
 const [search,setSearch]=useState("");
 const [status,setStatus]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [person,setPerson]=useState({beneficiaryCode:"",firstName:"",middleName:"",lastName:"",gender:"UNSPECIFIED",lgaId:"",interventionType:"Cash transfer",phone:"",ward:"",community:"",vulnerabilityCategory:"",householdId:""});
 const [home,setHome]=useState({householdCode:"",headName:"",lgaId:"",householdSize:"1",phone:"",ward:"",community:"",livelihood:""});
 const [review,setReview]=useState({beneficiaryId:"",verificationType:"DOCUMENT_AND_FIELD",status:"VERIFIED",findings:"",recommendations:""});
 const [assistance,setAssistance]=useState({beneficiaryId:"",supportType:"CASH",description:"",amount:"",quantity:"",distributionDate:"",referenceNumber:""});

 async function load() {
  setLoading(true);setError("");
  try {
   const [l,b,h,v,s]=await Promise.all([
    fetch("/api/lgas",{cache:"no-store"}),fetch("/api/beneficiaries",{cache:"no-store"}),
    fetch("/api/households",{cache:"no-store"}),fetch("/api/beneficiary-verifications",{cache:"no-store"}),
    fetch("/api/beneficiary-support",{cache:"no-store"})
   ]);
   const [ld,bd,hd,vd,sd]=await Promise.all([l.json(),b.json(),h.json(),v.json(),s.json()]);
   for(const [r,d] of [[l,ld],[b,bd],[h,hd],[v,vd],[s,sd]] as const) if(!r.ok) throw new Error(d.error||"Unable to load beneficiary workspace.");
   setLgas(Array.isArray(ld)?ld:ld.lgas||[]);
   setBeneficiaries(bd.beneficiaries||[]);setHouseholds(hd.households||[]);
   setVerifications(vd.verifications||[]);setSupport(sd.supportRecords||[]);
  } catch(e) {setError(e instanceof Error?e.message:"Unable to load beneficiary data.");}
  finally {setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 async function updateSupport(id:string,action:"APPROVE"|"REJECT"|"DISTRIBUTE") {
  setBusy(true);setError("");setMessage("");
  try {
   const body:Record<string,string>={action};
   if(action==="REJECT") {
    const reason=window.prompt("Enter the reason for rejecting this support record:");
    if(!reason?.trim()) return;
    body.reason=reason.trim();
   }
   if(action==="DISTRIBUTE") {
    const referenceNumber=window.prompt("Enter the distribution/payment reference number:");
    if(!referenceNumber?.trim()) return;
    body.referenceNumber=referenceNumber.trim();
    body.distributionDate=new Date().toISOString().slice(0,10);
   }
   const response=await fetch(`/api/beneficiary-support/${encodeURIComponent(id)}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const data=await response.json();
   if(!response.ok) throw new Error(data.error||"Unable to update support record.");
   setMessage(action==="APPROVE"?"Support record approved.":action==="REJECT"?"Support record rejected.":"Support distribution recorded.");
   await load();
  } catch(e) {setError(e instanceof Error?e.message:"Unable to update support record.");}
  finally {setBusy(false);}
 }
 async function submit(e:FormEvent<HTMLFormElement>,url:string,body:Record<string,unknown>,success:string,reset:()=>void) {
  e.preventDefault();setBusy(true);setError("");setMessage("");
  try {const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||"The request could not be completed.");setMessage(success);reset();await load();}
  catch(e){setError(e instanceof Error?e.message:"The request could not be completed.");}
  finally{setBusy(false);}
 }
 const filtered=useMemo(()=>beneficiaries.filter(x=>(!status||x.registrationStatus===status)&&(!search||[x.firstName,x.middleName,x.lastName,x.beneficiaryCode,x.phone,x.lgaName].some(v=>(v||"").toLowerCase().includes(search.toLowerCase())))),[beneficiaries,status,search]);
 const pending=beneficiaries.filter(x=>x.registrationStatus==="PENDING").length;
 const verified=beneficiaries.filter(x=>x.registrationStatus==="VERIFIED").length;
 const personName=(x:Beneficiary)=>[x.firstName,x.middleName,x.lastName].filter(Boolean).join(" ");
 return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8">
  <header><p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">AGILEMIS · Social protection</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Beneficiary Management</h1><p className="mt-2 text-slate-600">Manage household registration, beneficiary records, independent verification and programme support.</p></header>
  {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {message&&<p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
  <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
   {[["Registered beneficiaries",beneficiaries.length],["Pending verification",pending],["Verified beneficiaries",verified],["Households",households.length]].map(([label,value])=><div key={label} className="rounded-xl border bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{loading?"—":value}</p></div>)}
  </section>
  <nav aria-label="Beneficiary sections" className="flex flex-wrap gap-2 rounded-xl border bg-white p-2">{tabs.map(t=><button key={t.id} type="button" onClick={()=>{setTab(t.id);setError("");setMessage("");}} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab===t.id?"bg-emerald-700 text-white":"text-slate-700 hover:bg-slate-100"}`}>{t.label}</button>)}</nav>

  {tab==="beneficiaries"&&<div className="grid gap-5 lg:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.5fr)]">
   <section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Register beneficiary</h2><p className="mb-4 mt-1 text-xs text-slate-500">New registrations remain pending until independently verified.</p>
    <form className="grid gap-3" onSubmit={e=>submit(e,"/api/beneficiaries",person,"Beneficiary registered and queued for verification.",()=>setPerson({beneficiaryCode:"",firstName:"",middleName:"",lastName:"",gender:"UNSPECIFIED",lgaId:"",interventionType:"Cash transfer",phone:"",ward:"",community:"",vulnerabilityCategory:"",householdId:""}))}>
     <label className="text-sm font-medium">Beneficiary code *<input required maxLength={40} value={person.beneficiaryCode} onChange={e=>setPerson({...person,beneficiaryCode:e.target.value})} className={field} placeholder="e.g. BEN-GUS-0001"/></label>
     <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">First name *<input required value={person.firstName} onChange={e=>setPerson({...person,firstName:e.target.value})} className={field}/></label><label className="text-sm font-medium">Last name *<input required value={person.lastName} onChange={e=>setPerson({...person,lastName:e.target.value})} className={field}/></label></div>
     <label className="text-sm font-medium">Middle name<input value={person.middleName} onChange={e=>setPerson({...person,middleName:e.target.value})} className={field}/></label>
     <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Gender<select value={person.gender} onChange={e=>setPerson({...person,gender:e.target.value})} className={field}><option value="UNSPECIFIED">Unspecified</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></select></label><label className="text-sm font-medium">LGA *<select required value={person.lgaId} onChange={e=>setPerson({...person,lgaId:e.target.value})} className={field}><option value="">Select LGA</option>{lgas.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>
     <label className="text-sm font-medium">Intervention type *<select value={person.interventionType} onChange={e=>setPerson({...person,interventionType:e.target.value})} className={field}><option>Cash transfer</option><option>In-kind support</option><option>Livelihood support</option><option>Community infrastructure</option><option>Other</option></select></label>
     <label className="text-sm font-medium">Household (optional)<select value={person.householdId} onChange={e=>setPerson({...person,householdId:e.target.value})} className={field}><option value="">No household linked</option>{households.filter(h=>!person.lgaId||h.lgaId===person.lgaId).map(h=><option key={h.id} value={h.id}>{h.householdCode} · {h.headName}</option>)}</select></label>
     <label className="text-sm font-medium">Phone<input value={person.phone} onChange={e=>setPerson({...person,phone:e.target.value})} className={field}/></label>
     <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Ward<input value={person.ward} onChange={e=>setPerson({...person,ward:e.target.value})} className={field}/></label><label className="text-sm font-medium">Community<input value={person.community} onChange={e=>setPerson({...person,community:e.target.value})} className={field}/></label></div>
     <label className="text-sm font-medium">Vulnerability category<input value={person.vulnerabilityCategory} onChange={e=>setPerson({...person,vulnerabilityCategory:e.target.value})} className={field}/></label>
     <button disabled={busy||!lgas.length} className={button}> {busy?"Saving…":"Register beneficiary"} </button>
    </form>
   </section>
   <section className="min-w-0 rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Beneficiary register</h2><button type="button" onClick={()=>void load()} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
    <div className="mt-4 grid gap-2 sm:grid-cols-2"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, code, phone or LGA" className={field}/><select value={status} onChange={e=>setStatus(e.target.value)} className={field}><option value="">All registration statuses</option><option value="PENDING">Pending</option><option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option></select></div>
    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50"><tr>{["Code","Beneficiary","LGA","Intervention","Status"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{filtered.map(x=><tr key={x.id}><td className="p-3 font-semibold">{x.beneficiaryCode}</td><td className="p-3">{personName(x)}</td><td className="p-3">{x.lgaName}</td><td className="p-3">{x.interventionType}</td><td className="p-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs">{x.registrationStatus}</span></td></tr>)}{!loading&&!filtered.length&&<tr><td colSpan={5} className="p-5 text-center text-slate-500">No beneficiary records match this filter.</td></tr>}</tbody></table></div>
   </section>
  </div>}

  {tab==="households"&&<div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]"><section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Register household</h2><form className="mt-4 grid gap-3" onSubmit={e=>submit(e,"/api/households",{...home,householdSize:Number(home.householdSize)},"Household registered successfully.",()=>setHome({householdCode:"",headName:"",lgaId:"",householdSize:"1",phone:"",ward:"",community:"",livelihood:""}))}><label className="text-sm font-medium">Household code *<input required value={home.householdCode} onChange={e=>setHome({...home,householdCode:e.target.value})} className={field}/></label><label className="text-sm font-medium">Household head *<input required value={home.headName} onChange={e=>setHome({...home,headName:e.target.value})} className={field}/></label><label className="text-sm font-medium">LGA *<select required value={home.lgaId} onChange={e=>setHome({...home,lgaId:e.target.value})} className={field}><option value="">Select LGA</option>{lgas.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="text-sm font-medium">Household size *<input required type="number" min="1" max="100" value={home.householdSize} onChange={e=>setHome({...home,householdSize:e.target.value})} className={field}/></label><label className="text-sm font-medium">Phone<input value={home.phone} onChange={e=>setHome({...home,phone:e.target.value})} className={field}/></label><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Ward<input value={home.ward} onChange={e=>setHome({...home,ward:e.target.value})} className={field}/></label><label className="text-sm font-medium">Community<input value={home.community} onChange={e=>setHome({...home,community:e.target.value})} className={field}/></label></div><label className="text-sm font-medium">Livelihood<input value={home.livelihood} onChange={e=>setHome({...home,livelihood:e.target.value})} className={field}/></label><button disabled={busy||!lgas.length} className={button}>Register household</button></form></section><section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Household register ({households.length})</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-50"><tr>{["Code","Household head","LGA","Size","Beneficiaries"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{households.map(h=><tr key={h.id}><td className="p-3 font-semibold">{h.householdCode}</td><td className="p-3">{h.headName}</td><td className="p-3">{h.lgaName}</td><td className="p-3">{h.householdSize}</td><td className="p-3">{h.beneficiaryCount}</td></tr>)}{!loading&&!households.length&&<tr><td colSpan={5} className="p-4 text-center text-slate-500">No households registered.</td></tr>}</tbody></table></div></section></div>}

  {tab==="verification"&&<div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]"><section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Independent verification</h2><p className="mt-1 text-xs text-slate-500">The officer who registered a beneficiary cannot verify the same record.</p><form className="mt-4 grid gap-3" onSubmit={e=>submit(e,"/api/beneficiary-verifications",review,"Verification decision recorded.",()=>setReview({beneficiaryId:"",verificationType:"DOCUMENT_AND_FIELD",status:"VERIFIED",findings:"",recommendations:""}))}><label className="text-sm font-medium">Pending beneficiary *<select required value={review.beneficiaryId} onChange={e=>setReview({...review,beneficiaryId:e.target.value})} className={field}><option value="">Select beneficiary</option>{beneficiaries.filter(x=>x.registrationStatus==="PENDING").map(x=><option key={x.id} value={x.id}>{x.beneficiaryCode} · {personName(x)}</option>)}</select></label><label className="text-sm font-medium">Verification method<select value={review.verificationType} onChange={e=>setReview({...review,verificationType:e.target.value})} className={field}><option value="DOCUMENT_AND_FIELD">Document and field</option><option value="FIELD_VISIT">Field visit</option><option value="DOCUMENT_REVIEW">Document review</option><option value="COMMUNITY_VALIDATION">Community validation</option></select></label><label className="text-sm font-medium">Decision<select value={review.status} onChange={e=>setReview({...review,status:e.target.value})} className={field}><option value="VERIFIED">Verify</option><option value="REJECTED">Reject</option></select></label><label className="text-sm font-medium">Findings<textarea rows={3} value={review.findings} onChange={e=>setReview({...review,findings:e.target.value})} className={field}/></label><label className="text-sm font-medium">Recommendations<textarea rows={2} value={review.recommendations} onChange={e=>setReview({...review,recommendations:e.target.value})} className={field}/></label><button disabled={busy||!review.beneficiaryId} className={button}>Submit verification decision</button></form></section><section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Verification history</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-50"><tr>{["Beneficiary","Method","Decision","Officer","Date"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{verifications.map(v=><tr key={v.id}><td className="p-3">{v.beneficiaryCode} · {v.firstName} {v.lastName}</td><td className="p-3">{v.verificationType}</td><td className="p-3">{v.status}</td><td className="p-3">{v.officerName}</td><td className="p-3">{new Date(v.createdAt).toLocaleDateString("en-NG")}</td></tr>)}{!loading&&!verifications.length&&<tr><td colSpan={5} className="p-4 text-center text-slate-500">No verification decisions recorded.</td></tr>}</tbody></table></div></section></div>}

  {tab==="support"&&<div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]"><section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Record cash or in-kind support</h2><p className="mt-1 text-xs text-slate-500">Only verified beneficiaries are eligible. Records are created with pending status for independent processing.</p><form className="mt-4 grid gap-3" onSubmit={e=>submit(e,"/api/beneficiary-support",{...assistance,amount:assistance.amount||null,quantity:assistance.quantity||null},"Support record created with pending status.",()=>setAssistance({beneficiaryId:"",supportType:"CASH",description:"",amount:"",quantity:"",distributionDate:"",referenceNumber:""}))}><label className="text-sm font-medium">Verified beneficiary *<select required value={assistance.beneficiaryId} onChange={e=>setAssistance({...assistance,beneficiaryId:e.target.value})} className={field}><option value="">Select beneficiary</option>{beneficiaries.filter(x=>x.registrationStatus==="VERIFIED").map(x=><option key={x.id} value={x.id}>{x.beneficiaryCode} · {personName(x)}</option>)}</select></label><label className="text-sm font-medium">Support type<select value={assistance.supportType} onChange={e=>setAssistance({...assistance,supportType:e.target.value,amount:"",quantity:""})} className={field}><option value="CASH">Cash transfer</option><option value="IN_KIND">In-kind support</option></select></label>{assistance.supportType==="CASH"?<label className="text-sm font-medium">Amount (NGN) *<input required type="number" min="0.01" step="0.01" value={assistance.amount} onChange={e=>setAssistance({...assistance,amount:e.target.value})} className={field}/></label>:<label className="text-sm font-medium">Quantity *<input required type="number" min="1" step="1" value={assistance.quantity} onChange={e=>setAssistance({...assistance,quantity:e.target.value})} className={field}/></label>}<label className="text-sm font-medium">Description<input value={assistance.description} onChange={e=>setAssistance({...assistance,description:e.target.value})} className={field}/></label><label className="text-sm font-medium">Distribution date<input type="date" value={assistance.distributionDate} onChange={e=>setAssistance({...assistance,distributionDate:e.target.value})} className={field}/></label><label className="text-sm font-medium">Reference number<input value={assistance.referenceNumber} onChange={e=>setAssistance({...assistance,referenceNumber:e.target.value})} className={field}/></label><button disabled={busy||!assistance.beneficiaryId} className={button}>Save support record</button></form></section><section className="rounded-xl border bg-white p-5"><h2 className="text-lg font-bold">Support register</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50"><tr>{["Beneficiary","Type","Amount / quantity","Status","Recorded","Actions"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{support.map(s=><tr key={s.id}><td className="p-3">{s.beneficiaryCode} · {s.firstName} {s.lastName}</td><td className="p-3">{s.supportType}</td><td className="p-3">{s.amount!=null?`₦${Number(s.amount).toLocaleString("en-NG")}`:s.quantity??"—"}</td><td className="p-3">{s.status}</td><td className="p-3">{new Date(s.createdAt).toLocaleDateString("en-NG")}</td><td className="p-3"><div className="flex flex-wrap gap-2">{s.status==="PENDING"&&<><button type="button" disabled={busy} onClick={()=>void updateSupport(s.id,"APPROVE")} className="rounded-md bg-emerald-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Approve</button><button type="button" disabled={busy} onClick={()=>void updateSupport(s.id,"REJECT")} className="rounded-md border border-red-300 px-2 py-1 text-xs text-red-700 disabled:opacity-50">Reject</button></>}{s.status==="APPROVED"&&<button type="button" disabled={busy} onClick={()=>void updateSupport(s.id,"DISTRIBUTE")} className="rounded-md bg-blue-700 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Record distribution</button>}</div></td></tr>)}{!loading&&!support.length&&<tr><td colSpan={6} className="p-4 text-center text-slate-500">No support records.</td></tr>}</tbody></table></div></section></div>}
 </main>;
}
