"use client";

import { useEffect, useState, type FormEvent } from "react";

type Lga = { id: string; name: string };
type School = { id: string; name: string; lgaId: string };
type Project = {
  id: string; projectCode: string; title: string; component: string;
  status: string; approvedBudget: string | number | null; contractAmount: string | number | null;
  lga: { id: string; name: string }; school: { id: string; name: string } | null;
  expectedCompletion: string | null; latitude: number | null; longitude: number | null;
};

const empty = { projectCode: "", title: "", component: "Infrastructure", description: "", lgaId: "", schoolId: "", approvedBudget: "", contractAmount: "", startDate: "", expectedCompletion: "", latitude: "", longitude: "" };

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [lgas, setLgas] = useState<Lga[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  async function load() {
    setLoading(true); setError("");
    try {
      const [p, l, s] = await Promise.all([fetch("/api/projects"), fetch("/api/lgas"), fetch("/api/schools")]);
      const readJson = async (response: Response, label: string) => {
        const raw = await response.text();
        if (!raw.trim()) throw new Error(`${label} returned an empty response (HTTP ${response.status}).`);
        try { return JSON.parse(raw) as Record<string, unknown> | unknown[]; }
        catch { throw new Error(`${label} returned invalid JSON (HTTP ${response.status}).`); }
      };
      const [pd, ld, sd] = await Promise.all([
        readJson(p, "Projects API"), readJson(l, "LGA API"), readJson(s, "Schools API")
      ]);
      const errorMessage = (value: Record<string, unknown> | unknown[]) =>
        !Array.isArray(value) && typeof value.error === "string" ? value.error : null;
      if (!p.ok || !l.ok || !s.ok) {
        throw new Error(errorMessage(pd) || errorMessage(ld) || errorMessage(sd) || "Unable to load project data.");
      }
      const projectData = !Array.isArray(pd) ? pd : {};
      const lgaData = Array.isArray(ld) ? ld : !Array.isArray(ld) && Array.isArray(ld.lgas) ? ld.lgas : [];
      const schoolData = Array.isArray(sd) ? sd : !Array.isArray(sd) && Array.isArray(sd.schools) ? sd.schools : [];
      setProjects(Array.isArray(projectData.projects) ? projectData.projects as Project[] : []);
      setLgas(lgaData as Lga[]);
      setSchools(schoolData as School[]);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load data."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError(""); setStatus("");
    try {
      const response = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        ...form, approvedBudget: form.approvedBudget === "" ? null : Number(form.approvedBudget),
        contractAmount: form.contractAmount === "" ? null : Number(form.contractAmount),\n        latitude: form.latitude === "" ? null : Number(form.latitude), longitude: form.longitude === "" ? null : Number(form.longitude),
        schoolId: form.schoolId || null, startDate: form.startDate || null, expectedCompletion: form.expectedCompletion || null
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Project registration failed.");
      setStatus("Project registered successfully."); setForm(empty); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Project registration failed."); }
    finally { setSaving(false); }
  }

  const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
  const filteredSchools = schools.filter(s => !form.lgaId || s.lgaId === form.lgaId);
  const visibleProjects = projects.filter(p => {
    const term = search.trim().toLowerCase();
    const matchesText = !term || [p.projectCode,p.title,p.component,p.lga.name,p.school?.name ?? ""].some(value => value.toLowerCase().includes(term));
    return matchesText && (statusFilter === "ALL" || p.status === statusFilter);
  });
  return <main className="min-h-screen p-5 md:p-8"><div className="mx-auto max-w-7xl">
    <div className="mb-7"><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILEMIS · Infrastructure Management</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Project Register</h1><p className="mt-2 text-slate-600">Register, track and review programme projects across Local Government Areas.</p></div>
    {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {status && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-green-800">{status}</p>}
    <section className="mb-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
      <h2 className="text-lg font-semibold text-slate-900">Register a project</h2>
      <form onSubmit={submit} className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">Project code<input className={field+" mt-1"} required maxLength={60} value={form.projectCode} onChange={e=>setForm({...form,projectCode:e.target.value})} /></label>
        <label className="text-sm font-medium">Project title<input className={field+" mt-1"} required maxLength={200} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} /></label>
        <label className="text-sm font-medium">Programme component<input className={field+" mt-1"} required value={form.component} onChange={e=>setForm({...form,component:e.target.value})} /></label>
        <label className="text-sm font-medium">LGA<select className={field+" mt-1"} required value={form.lgaId} onChange={e=>setForm({...form,lgaId:e.target.value,schoolId:""})}><option value="">Select LGA</option>{lgas.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label className="text-sm font-medium">Linked school (optional)<select className={field+" mt-1"} value={form.schoolId} onChange={e=>setForm({...form,schoolId:e.target.value})}><option value="">No school selected</option>{filteredSchools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="text-sm font-medium">Approved budget<input className={field+" mt-1"} type="number" min="0" step="0.01" value={form.approvedBudget} onChange={e=>setForm({...form,approvedBudget:e.target.value})} /></label>
        <label className="text-sm font-medium">Contract amount<input className={field+" mt-1"} type="number" min="0" step="0.01" value={form.contractAmount} onChange={e=>setForm({...form,contractAmount:e.target.value})} /></label>
        <label className="text-sm font-medium">Start date<input className={field+" mt-1"} type="date" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value})} /></label>
        <label className="text-sm font-medium">Expected completion<input className={field+" mt-1"} type="date" value={form.expectedCompletion} onChange={e=>setForm({...form,expectedCompletion:e.target.value})} /></label>
        <div className="md:col-span-2 lg:col-span-3 rounded-lg border border-blue-100 bg-blue-50/60 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Project site location (GPS coordinates)</h3>
          <p className="mt-1 text-xs text-slate-600">Enter the latitude and longitude of the actual project site. Both fields are optional; use decimal degrees, for example 12.1667 and 6.6667.</p>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <label className="text-sm font-medium">Latitude<input aria-label="Project site latitude" className={field+" mt-1"} type="number" inputMode="decimal" step="any" min="-90" max="90" placeholder="e.g. 12.1667" value={form.latitude} onChange={e=>setForm({...form,latitude:e.target.value})} /></label>
            <label className="text-sm font-medium">Longitude<input aria-label="Project site longitude" className={field+" mt-1"} type="number" inputMode="decimal" step="any" min="-180" max="180" placeholder="e.g. 6.6667" value={form.longitude} onChange={e=>setForm({...form,longitude:e.target.value})} /></label>
          </div>
        </div>
        <label className="text-sm font-medium md:col-span-2 lg:col-span-3">Description<textarea className={field+" mt-1"} rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} /></label>
        <div className="md:col-span-2 lg:col-span-3"><button disabled={saving} className="rounded-lg bg-blue-800 px-5 py-2.5 font-semibold text-white hover:bg-blue-900 disabled:opacity-50">{saving ? "Saving…" : "Register project"}</button></div>
      </form>
    </section>
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Registered projects ({visibleProjects.length} of {projects.length})</h2><button onClick={()=>void load()} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
      <div className="mt-4 grid gap-3 md:grid-cols-2"><label className="text-sm font-medium">Search projects<input aria-label="Search projects" placeholder="Search code, title, component, LGA or school" className={field+" mt-1"} value={search} onChange={e=>setSearch(e.target.value)} /></label><label className="text-sm font-medium">Filter by status<select className={field+" mt-1"} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All statuses</option>{Array.from(new Set(projects.map(p=>p.status))).sort().map(value=><option key={value} value={value}>{value.replaceAll("_"," ")}</option>)}</select></label></div>
      {loading ? <p className="py-8 text-slate-500">Loading projects…</p> : projects.length===0 ? <p className="py-8 text-slate-500">No projects found for your access scope.</p> : visibleProjects.length===0 ? <p className="py-8 text-slate-500">No projects match the selected search and status filters.</p> :
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{["Code / Project","Component","LGA / School","Site coordinates","Status","Approved budget","Contract"].map(x=><th key={x} className="p-3 font-semibold">{x}</th>)}</tr></thead><tbody>{visibleProjects.map(p=><tr key={p.id} className="border-t"><td className="p-3"><div className="font-semibold text-slate-900">{p.title}</div><div className="text-xs text-slate-500">{p.projectCode}</div></td><td className="p-3">{p.component}</td><td className="p-3">{p.lga.name}<div className="text-xs text-slate-500">{p.school?.name ?? "—"}</div></td><td className="p-3">{p.latitude != null && p.longitude != null ? <><span className="whitespace-nowrap">{p.latitude.toFixed(6)}, {p.longitude.toFixed(6)}</span><a className="mt-1 block text-xs text-blue-700 underline" href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`} target="_blank" rel="noreferrer">Open map</a></> : "Not recorded"}</td><td className="p-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{p.status.replaceAll("_"," ")}</span></td><td className="p-3">{p.approvedBudget==null?"—":Number(p.approvedBudget).toLocaleString()}</td><td className="p-3">{p.contractAmount==null?"—":Number(p.contractAmount).toLocaleString()}</td></tr>)}</tbody></table></div>}
    </section>
  </div></main>;
}
