"use client";

import { useCallback, useEffect, useState } from "react";

type School = { id: string; name: string; schoolCode: string };
type Asset = { id: string; assetCode: string; assetName: string; schoolId: string; school: { name: string } };
type Movement = {
  id: string;
  movedAt: string;
  reason: string;
  toLocation?: string | null;
  asset: { assetCode: string; assetName: string };
  fromSchool: { name: string };
  toSchool: { name: string };
  movedBy: { fullName: string };
};

export default function AssetMovementsPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [assetId, setAssetId] = useState("");
  const [toSchoolId, setToSchoolId] = useState("");
  const [toLocation, setToLocation] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [a, s, m] = await Promise.all([
        fetch("/api/school-assets"),
        fetch("/api/schools"),
        fetch("/api/school-assets/movements"),
      ]);
      if (!a.ok || !s.ok || !m.ok) throw new Error("Unable to load assets, schools or movement history.");
      const [ad, sd, md] = await Promise.all([a.json(), s.json(), m.json()]);
      setAssets(Array.isArray(ad) ? ad : []);
      setSchools(Array.isArray(sd) ? sd : []);
      setMovements(Array.isArray(md) ? md : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/school-assets/movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId, toSchoolId, toLocation, reason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Transfer failed.");
      setMessage("Asset transfer recorded and the asset register updated.");
      setAssetId("");
      setToSchoolId("");
      setToLocation("");
      setReason("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to transfer asset.");
    } finally {
      setSaving(false);
    }
  }

  const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
  const eligibleAssets = assets.filter((asset) => {
    const current = asset as Asset & { status?: string };
    return current.status !== "RETIRED" && current.status !== "DISPOSED";
  });

  return (
    <main className="min-h-screen bg-gray-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILE-PMIS | Zamfara State</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">School Asset Transfers</h1>
          <p className="mt-1 text-sm text-gray-600">Transfer registered assets between schools with a permanent movement history and audit trail.</p>
          <a className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline" href="/school-assets">← Back to asset register</a>
        </header>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{message}</p>}

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Record an asset transfer</h2>
          <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-gray-700">Asset
              <select required className={field} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">Select asset</option>
                {eligibleAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.assetCode} — {asset.assetName} (currently: {asset.school.name})</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">Receiving school
              <select required className={field} value={toSchoolId} onChange={(e) => setToSchoolId(e.target.value)}>
                <option value="">Select receiving school</option>
                {schools.map((school) => <option key={school.id} value={school.id}>{school.name} ({school.schoolCode})</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">New physical location
              <input className={field} maxLength={200} value={toLocation} onChange={(e) => setToLocation(e.target.value)} placeholder="e.g. ICT laboratory" />
            </label>
            <label className="text-sm font-medium text-gray-700 md:col-span-2">Reason for transfer
              <textarea required minLength={3} maxLength={1000} rows={3} className={field} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain the approved operational reason for moving this asset." />
            </label>
            <div className="md:col-span-2">
              <button disabled={saving} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{saving ? "Recording..." : "Record transfer"}</button>
            </div>
          </form>
          <p className="mt-3 text-xs text-gray-500">Transfers are restricted to schools within your authorized LGA scope. Retired and disposed assets cannot be transferred.</p>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Movement history</h2>
          {loading ? <p className="py-8 text-center text-gray-500">Loading movement history...</p> : movements.length === 0 ? <p className="py-8 text-center text-gray-500">No asset transfers have been recorded.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-gray-50 text-gray-600"><tr>{["Date","Asset","From school","To school","New location","Recorded by","Reason"].map((h) => <th key={h} className="px-3 py-3 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-gray-100">{movements.map((m) => <tr key={m.id}>
                  <td className="px-3 py-3">{new Date(m.movedAt).toLocaleDateString("en-NG")}</td>
                  <td className="px-3 py-3"><strong>{m.asset.assetCode}</strong><br />{m.asset.assetName}</td>
                  <td className="px-3 py-3">{m.fromSchool.name}</td>
                  <td className="px-3 py-3">{m.toSchool.name}</td>
                  <td className="px-3 py-3">{m.toLocation || "Not specified"}</td>
                  <td className="px-3 py-3">{m.movedBy.fullName}</td>
                  <td className="max-w-xs whitespace-normal px-3 py-3">{m.reason}</td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
