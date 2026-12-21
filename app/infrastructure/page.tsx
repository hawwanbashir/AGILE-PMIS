"use client";

import { useEffect, useState, type FormEvent } from "react";

type Project = { id: string; projectCode: string; title: string; lga: { name: string } };
type ProgressUpdate = {
  id: string; reportDate: string; progressPercent: number; milestone: string | null;
  workCompleted: string; issues: string | null; nextSteps: string | null;
  contractorName: string | null; expenditureToDate: string | number | null;
  project: { projectCode: string; title: string; lga: { name: string } };
  submittedBy: { fullName: string };
};

const initial = { projectId: "", reportDate: new Date().toISOString().slice(0, 10), progressPercent: "0", milestone: "", workCompleted: "", issues: "", nextSteps: "", contractorName: "", expenditureToDate: "" };

export default function InfrastructurePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [updates, setUpdates] = useState<ProgressUpdate[]>([]);
  const [form, setForm] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const [projectResponse, updateResponse] = await Promise.all([
        fetch("/api/projects"), fetch("/api/infrastructure/progress")
      ]);
      const [projectData, updateData] = await Promise.all([projectResponse.json(), updateResponse.json()]);
      if (!projectResponse.ok || !updateResponse.ok) throw new Error(projectData.error || updateData.error || "Unable to load infrastructure records.");
      setProjects(projectData.projects ?? []);
      setUpdates(updateData.updates ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load infrastructure records."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/infrastructure/progress", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, progressPercent: Number(form.progressPercent), expenditureToDate: form.expenditureToDate === "" ? null : form.expenditureToDate })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save progress update.");
      setMessage("Construction progress update recorded.");
      setForm(initial);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save progress update."); }
    finally { setSaving(false); }
  }

  const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
  return <main className="min-h-screen bg-slate-50 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
    <header>
      <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILEMIS · Infrastructure Management</p>
      <h1 className="mt-1 text-3xl font-bold text-slate-900">Construction & Rehabilitation Progress</h1>
      <p className="mt-2 text-slate-600">Record contractor progress, completed work, implementation issues and cumulative expenditure against registered projects.</p>
    </header>

    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
      <h2 className="text-lg font-semibold text-slate-900">Submit progress update</h2>
      <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium text-slate-700">Infrastructure project *
          <select className={field} required value={form.projectId} onChange={e=>setForm({...form,projectId:e.target.value})}>
            <option value="">Select registered project</option>
            {projects.map(p=><option key={p.id} value={p.id}>{p.projectCode} — {p.title} ({p.lga.name})</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">Report date *
          <input className={field} type="date" required value={form.reportDate} onChange={e=>setForm({...form,reportDate:e.target.value})}/>
        </label>
        <label className="text-sm font-medium text-slate-700">Physical progress (%) *
          <input className={field} type="number" min="0" max="100" step="1" required value={form.progressPercent} onChange={e=>setForm({...form,progressPercent:e.target.value})}/>
        </label>
        <label className="text-sm font-medium text-slate-700">Milestone
          <input className={field} maxLength={200} value={form.milestone} onChange={e=>setForm({...form,milestone:e.target.value})} placeholder="e.g. Foundation completed"/>
        </label>
        <label className="text-sm font-medium text-slate-700">Contractor
          <input className={field} maxLength={200} value={form.contractorName} onChange={e=>setForm({...form,contractorName:e.target.value})}/>
        </label>
        <label className="text-sm font-medium text-slate-700">Cumulative expenditure (₦)
          <input className={field} type="number" min="0" step="0.01" value={form.expenditureToDate} onChange={e=>setForm({...form,expenditureToDate:e.target.value})}/>
        </label>
        <label className="text-sm font-medium text-slate-700 md:col-span-2 lg:col-span-3">Work completed *
          <textarea className={field} required rows={3} maxLength={10000} value={form.workCompleted} onChange={e=>setForm({...form,workCompleted:e.target.value})}/>
        </label>
        <label className="text-sm font-medium text-slate-700">Implementation issues
          <textarea className={field} rows={3} maxLength={5000} value={form.issues} onChange={e=>setForm({...form,issues:e.target.value})}/>
        </label>
        <label className="text-sm font-medium text-slate-700">Next steps
          <textarea className={field} rows={3} maxLength={5000} value={form.nextSteps} onChange={e=>setForm({...form,nextSteps:e.target.value})}/>
        </label>
        <div className="flex items-end"><button disabled={saving || projects.length===0} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{saving ? "Saving..." : "Record progress"}</button></div>
      </form>
      {projects.length===0 && !loading && <p className="mt-3 text-sm text-amber-700">Register an infrastructure project before submitting progress updates.</p>}
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-slate-900">Progress history</h2><span className="text-sm text-slate-500">{updates.length} records</span></div>
      {loading ? <p className="py-8 text-center text-slate-500">Loading progress history…</p> : updates.length===0 ? <p className="py-8 text-center text-slate-500">No construction progress updates recorded yet.</p> :
        <div className="space-y-4">{updates.map(update=><article key={update.id} className="rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="font-semibold text-slate-900">{update.project.projectCode} — {update.project.title}</h3><p className="mt-1 text-xs text-slate-500">{update.project.lga.name} · {new Date(update.reportDate).toLocaleDateString()} · Submitted by {update.submittedBy.fullName}</p></div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">{update.progressPercent}% complete</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{width: update.progressPercent + "%"}}/></div>
          {update.milestone && <p className="mt-3 text-sm"><strong>Milestone:</strong> {update.milestone}</p>}
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{update.workCompleted}</p>
          {update.issues && <p className="mt-2 text-sm text-amber-800"><strong>Issues:</strong> {update.issues}</p>}
          {update.nextSteps && <p className="mt-2 text-sm text-slate-700"><strong>Next steps:</strong> {update.nextSteps}</p>}
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">{update.contractorName && <span>Contractor: {update.contractorName}</span>}{update.expenditureToDate!==null && <span>Cumulative expenditure: ₦{Number(update.expenditureToDate).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}</span>}</div>
        </article>)}</div>}
    </section>
  </div></main>;
}
