"use client";

import { useCallback, useEffect, useState } from "react";

type Lga = { id: string; name: string };
type Line = { id: string; expectedQuantity: number; countedQuantity: number | null; variance: number | null; conditionNote?: string | null; evidenceReference?: string | null; asset: { assetCode: string; assetName: string; category: string; school: { name: string } } };
type Stocktake = { id: string; reference: string; title: string; status: string; notes?: string | null; lga: Lga; createdBy: { fullName: string }; reviewedBy?: { fullName: string } | null; reviewNote?: string | null; lines: Line[] };

export default function SchoolAssetStocktakesPage() {
  const [lgas, setLgas] = useState<Lga[]>([]);
  const [items, setItems] = useState<Stocktake[]>([]);
  const [selected, setSelected] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [title, setTitle] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [evidence, setEvidence] = useState<Record<string, string>>({});
  const [reviewNote, setReviewNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [lr, sr] = await Promise.all([fetch("/api/lgas"), fetch("/api/school-assets/stocktakes")]);
      const [ld, sd] = await Promise.all([lr.json(), sr.json()]);
      if (!lr.ok || !sr.ok) throw new Error(ld.error || sd.error || "Unable to load stocktake records.");
      const ls = Array.isArray(ld) ? ld : [], ss = Array.isArray(sd) ? sd : [];
      setLgas(ls); setItems(ss);
      setLgaId(current => current || ls[0]?.id || "");
      setSelected(current => current || ss[0]?.id || "");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load records."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const active = items.find(x => x.id === selected) ?? null;

  async function action(payload: Record<string, unknown>, success: string) {
    setSaving(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/school-assets/stocktakes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Stocktake update failed.");
      setMessage(success); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Stocktake update failed."); }
    finally { setSaving(false); }
  }
  async function create(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/school-assets/stocktakes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lgaId, title }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Unable to create stocktake.");
      setTitle(""); setMessage("Stocktake created. Record the physical count for every asset line."); await load(); setSelected(d.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create stocktake."); }
    finally { setSaving(false); }
  }
  const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
  const counted = active?.lines.filter(x => x.countedQuantity !== null).length ?? 0;
  return <main className="min-h-screen bg-gray-100 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
    <header><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILE-PMIS | Zamfara State</p><h1 className="mt-1 text-2xl font-bold text-gray-900">Physical School Asset Stocktake</h1><p className="mt-1 text-sm text-gray-600">Reconcile the register against physical counts. Variances are recorded for review; the stocktake never overwrites registered asset quantities.</p><a className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline" href="/school-assets">← Back to asset register</a></header>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{message}</p>}
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-bold text-gray-900">Start a stocktake</h2><form onSubmit={create} className="grid gap-3 md:grid-cols-3">
      <label className="text-sm font-medium text-gray-700">LGA<select className={field+" mt-1"} required value={lgaId} onChange={e=>setLgaId(e.target.value)}><option value="">Select LGA</option>{lgas.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="text-sm font-medium text-gray-700 md:col-span-1">Stocktake title<input className={field+" mt-1"} required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. 2026 annual school asset count"/></label>
      <div className="flex items-end"><button disabled={saving||!lgaId} className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving...":"Create stocktake"}</button></div>
    </form></section>
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold text-gray-900">Stocktake register</h2><button onClick={()=>void load()} className="text-sm font-semibold text-blue-700 hover:underline">Refresh</button></div>
      {loading?<p className="py-8 text-center text-gray-500">Loading stocktakes...</p>:items.length===0?<p className="py-8 text-center text-gray-500">No stocktakes created yet.</p>:<div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-gray-50"><tr>{["Reference","Title","LGA","Status","Count progress","Created by"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{items.map(x=><tr key={x.id} onClick={()=>setSelected(x.id)} className={"cursor-pointer "+(selected===x.id?"bg-blue-50":"hover:bg-gray-50")}><td className="p-3 font-semibold">{x.reference}</td><td className="p-3">{x.title}</td><td className="p-3">{x.lga.name}</td><td className="p-3">{x.status}</td><td className="p-3">{x.lines.filter(y=>y.countedQuantity!==null).length}/{x.lines.length}</td><td className="p-3">{x.createdBy.fullName}</td></tr>)}</tbody></table></div>}
    </section>
    {active&&<section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-gray-900">{active.title}</h2><p className="text-sm text-gray-500">{active.reference} · {active.lga.name} · {active.status}</p></div><p className="text-sm font-semibold text-gray-700">{counted} of {active.lines.length} counted</p></div>
      {active.status==="IN_PROGRESS"&&<div className="space-y-3">{active.lines.map(line=><div key={line.id} className="grid gap-3 rounded-lg border border-gray-200 p-3 md:grid-cols-5"><div className="md:col-span-2"><p className="font-semibold text-gray-900">{line.asset.assetCode} — {line.asset.assetName}</p><p className="text-xs text-gray-500">{line.asset.category} · {line.asset.school.name} · Register quantity: {line.expectedQuantity}</p></div><label className="text-xs font-medium text-gray-600">Physical count<input type="number" min="0" step="1" className={field+" mt-1"} value={counts[line.id]??(line.countedQuantity===null?"":String(line.countedQuantity))} onChange={e=>setCounts(v=>({...v,[line.id]:e.target.value}))}/></label><label className="text-xs font-medium text-gray-600">Condition / variance note<input className={field+" mt-1"} maxLength={1000} value={notes[line.id]??line.conditionNote??""} onChange={e=>setNotes(v=>({...v,[line.id]:e.target.value}))}/></label><div className="flex items-end"><button disabled={saving||counts[line.id]===undefined&&line.countedQuantity===null} onClick={()=>void action({stocktakeId:active.id,action:"COUNT_LINE",lineId:line.id,countedQuantity:counts[line.id]??line.countedQuantity,conditionNote:notes[line.id]??line.conditionNote,evidenceReference:evidence[line.id]??line.evidenceReference},"Physical count saved.")} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Save count</button></div><label className="text-xs font-medium text-gray-600 md:col-span-5">Evidence reference (optional)<input className={field+" mt-1"} maxLength={500} value={evidence[line.id]??line.evidenceReference??""} onChange={e=>setEvidence(v=>({...v,[line.id]:e.target.value}))} placeholder="Photo ID, paper form reference or document number"/></label></div>)}</div>}
      {active.lines.length>0&&<div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-gray-50"><tr>{["Asset","School","Expected","Counted","Variance"].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody className="divide-y">{active.lines.map(x=><tr key={x.id}><td className="p-3">{x.asset.assetCode} — {x.asset.assetName}</td><td className="p-3">{x.asset.school.name}</td><td className="p-3">{x.expectedQuantity}</td><td className="p-3">{x.countedQuantity??"Pending"}</td><td className={"p-3 font-semibold "+((x.variance??0)!==0?"text-amber-700":"text-gray-700")}>{x.variance??"—"}</td></tr>)}</tbody></table></div>}
      {active.status==="IN_PROGRESS"&&<button disabled={saving||counted!==active.lines.length} onClick={()=>void action({stocktakeId:active.id,action:"SUBMIT"},"Stocktake submitted for independent review.")} className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Submit for review</button>}
      {active.status==="SUBMITTED"&&<div className="space-y-3"><label className="block text-sm font-medium text-gray-700">Review note<textarea className={field+" mt-1"} rows={2} maxLength={2000} value={reviewNote} onChange={e=>setReviewNote(e.target.value)}/></label><div className="flex gap-2"><button disabled={saving} onClick={()=>void action({stocktakeId:active.id,action:"APPROVE",reviewNote},"Stocktake approved.")} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button><button disabled={saving} onClick={()=>void action({stocktakeId:active.id,action:"REJECT",reviewNote},"Stocktake rejected.")} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Reject</button></div><p className="text-xs text-gray-500">Approval controls are restricted by the API to a different state-level reviewer. A stocktake cannot be approved by its creator.</p></div>}
      {active.reviewNote&&<p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">Review note: {active.reviewNote}</p>}
    </section>}
  </div></main>;
}
