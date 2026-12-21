"use client";

import { useCallback, useEffect, useState } from "react";

type Asset = { id: string; assetCode: string; assetName: string; status: string; school: { name: string } };
type Inspection = {
  id: string; condition: string; functional: boolean; inspectionDate: string; findings: string;
  locationChecked?: string | null; recommendedAction?: string | null; estimatedRepairCost?: string | number | null;
  nextInspectionDate?: string | null; asset: { assetCode: string; assetName: string; school: { name: string } };
  inspectedBy: { fullName: string };
};

export default function AssetInspectionsPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [records, setRecords] = useState<Inspection[]>([]);
  const [assetId, setAssetId] = useState("");
  const [condition, setCondition] = useState("GOOD");
  const [functional, setFunctional] = useState(true);
  const [inspectionDate, setInspectionDate] = useState(new Date().toISOString().slice(0,10));
  const [locationChecked, setLocationChecked] = useState("");
  const [findings, setFindings] = useState("");
  const [recommendedAction, setRecommendedAction] = useState("");
  const [estimatedRepairCost, setEstimatedRepairCost] = useState("");
  const [nextInspectionDate, setNextInspectionDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [a, i] = await Promise.all([fetch("/api/school-assets"), fetch("/api/school-assets/inspections")]);
      if (!a.ok || !i.ok) throw new Error("Unable to load assets or inspection records.");
      const [ad, id] = await Promise.all([a.json(), i.json()]);
      setAssets(Array.isArray(ad) ? ad : []); setRecords(Array.isArray(id) ? id : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load records."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/school-assets/inspections", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId, condition, functional, inspectionDate, locationChecked, findings, recommendedAction, estimatedRepairCost, nextInspectionDate }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Inspection submission failed.");
      setMessage("Asset condition inspection recorded; the asset register condition was updated.");
      setAssetId(""); setFindings(""); setRecommendedAction(""); setEstimatedRepairCost(""); setNextInspectionDate(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save inspection."); }
    finally { setSaving(false); }
  }

  const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
  const eligibleAssets = assets.filter((a) => !["RETIRED", "DISPOSED"].includes(a.status));

  return (
    <main className="min-h-screen bg-gray-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILE-PMIS | Zamfara State</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">School Asset Condition Inspections</h1>
          <p className="mt-1 text-sm text-gray-600">Record physical inspections, functionality, findings, repair estimates and the next inspection date.</p>
          <a href="/school-assets" className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">← Back to asset register</a>
        </header>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{message}</p>}

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Record condition inspection</h2>
          <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-gray-700">Asset
              <select required className={field} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">Select asset</option>
                {eligibleAssets.map((a) => <option key={a.id} value={a.id}>{a.assetCode} — {a.assetName} ({a.school.name})</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">Condition rating
              <select className={field} value={condition} onChange={(e) => setCondition(e.target.value)}>
                {["EXCELLENT","GOOD","FAIR","POOR","CRITICAL"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">Inspection date
              <input required type="date" className={field} value={inspectionDate} onChange={(e) => setInspectionDate(e.target.value)} />
            </label>
            <label className="text-sm font-medium text-gray-700">Next inspection date
              <input type="date" className={field} value={nextInspectionDate} onChange={(e) => setNextInspectionDate(e.target.value)} />
            </label>
            <label className="text-sm font-medium text-gray-700">Physical location checked
              <input maxLength={200} className={field} value={locationChecked} onChange={(e) => setLocationChecked(e.target.value)} placeholder="e.g. classroom block / ICT lab" />
            </label>
            <label className="flex items-center gap-3 rounded-lg border border-gray-200 p-3 text-sm font-medium text-gray-700">
              <input type="checkbox" checked={functional} onChange={(e) => setFunctional(e.target.checked)} /> Asset is functional
            </label>
            <label className="text-sm font-medium text-gray-700 md:col-span-2">Inspection findings
              <textarea required minLength={5} maxLength={1000} rows={3} className={field} value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="Describe physical condition, defects and evidence observed." />
            </label>
            <label className="text-sm font-medium text-gray-700">Recommended action
              <textarea maxLength={1000} rows={2} className={field} value={recommendedAction} onChange={(e) => setRecommendedAction(e.target.value)} placeholder="Repair, replace, monitor or other action." />
            </label>
            <label className="text-sm font-medium text-gray-700">Estimated repair cost (₦)
              <input type="number" min="0" step="0.01" className={field} value={estimatedRepairCost} onChange={(e) => setEstimatedRepairCost(e.target.value)} />
            </label>
            <div className="md:col-span-2"><button disabled={saving || eligibleAssets.length === 0} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : "Save inspection"}</button></div>
          </form>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Inspection history</h2>
          {loading ? <p className="py-8 text-center text-gray-500">Loading inspection history...</p> : records.length === 0 ? <p className="py-8 text-center text-gray-500">No asset inspections recorded.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-left text-sm">
                <thead className="bg-gray-50 text-gray-600"><tr>{["Date","Asset","School","Condition","Functional","Findings","Recommended action","Repair estimate","Inspector"].map((h) => <th key={h} className="px-3 py-3 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-gray-100">{records.map((r) => <tr key={r.id}>
                  <td className="px-3 py-3">{new Date(r.inspectionDate).toLocaleDateString("en-NG")}</td>
                  <td className="px-3 py-3"><strong>{r.asset.assetCode}</strong><br />{r.asset.assetName}</td>
                  <td className="px-3 py-3">{r.asset.school.name}</td>
                  <td className="px-3 py-3">{r.condition}</td>
                  <td className="px-3 py-3">{r.functional ? "Yes" : "No"}</td>
                  <td className="max-w-xs whitespace-normal px-3 py-3">{r.findings}</td>
                  <td className="max-w-xs whitespace-normal px-3 py-3">{r.recommendedAction || "—"}</td>
                  <td className="px-3 py-3">{r.estimatedRepairCost == null ? "—" : `₦${Number(r.estimatedRepairCost).toLocaleString("en-NG")}`}</td>
                  <td className="px-3 py-3">{r.inspectedBy.fullName}</td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
