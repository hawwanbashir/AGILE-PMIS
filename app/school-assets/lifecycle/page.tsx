"use client";

import { useCallback, useEffect, useState } from "react";

type Asset = { id: string; assetCode: string; assetName: string; status: string; school: { name: string } };
type RequestItem = {
  id: string; requestType: "RETIRE" | "DISPOSE"; reason: string; evidenceNote?: string | null;
  status: "SUBMITTED" | "APPROVED" | "REJECTED"; reviewNote?: string | null; requestedAt: string;
  asset: { id: string; assetCode: string; assetName: string; status: string; school: { name: string } };
  requestedBy: { id: string; fullName: string }; reviewedBy?: { fullName: string } | null;
};

export default function AssetLifecyclePage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [assetId, setAssetId] = useState("");
  const [requestType, setRequestType] = useState<"RETIRE" | "DISPOSE">("RETIRE");
  const [reason, setReason] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [currentUserId, setCurrentUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [assetResponse, requestResponse, meResponse] = await Promise.all([
        fetch("/api/school-assets"), fetch("/api/school-assets/lifecycle"), fetch("/api/auth/me"),
      ]);
      if (!assetResponse.ok || !requestResponse.ok) throw new Error("Unable to load asset lifecycle records.");
      const [assetData, requestData] = await Promise.all([assetResponse.json(), requestResponse.json()]);
      setAssets(Array.isArray(assetData) ? assetData : []);
      setRequests(Array.isArray(requestData) ? requestData : []);
      if (meResponse.ok) {
        const me = await meResponse.json();
        setCurrentUserId(me?.user?.id || me?.id || "");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load records.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/school-assets/lifecycle", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetId, requestType, reason, evidenceNote }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Request submission failed.");
      setMessage("Asset lifecycle request submitted for independent review.");
      setAssetId(""); setReason(""); setEvidenceNote(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to submit request."); }
    finally { setSaving(false); }
  }

  async function review(id: string, decision: "APPROVE" | "REJECT") {
    setError(""); setMessage("");
    try {
      const reviewNote = reviewNotes[id] || "";
      const response = await fetch(`/api/school-assets/lifecycle/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reviewNote }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Review failed.");
      setMessage(`Request ${decision.toLowerCase()}d successfully.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to review request."); }
  }

  const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
  const eligibleAssets = assets.filter((a) => requestType === "RETIRE" ? !["RETIRED", "DISPOSED"].includes(a.status) : a.status === "RETIRED");

  return (
    <main className="min-h-screen bg-gray-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILE-PMIS | Zamfara State</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Asset Retirement & Disposal</h1>
          <p className="mt-1 text-sm text-gray-600">Submit asset retirement or disposal requests and maintain independent review records.</p>
          <a className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline" href="/school-assets">← Back to asset register</a>
        </header>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{message}</p>}

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Submit lifecycle request</h2>
          <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-gray-700">Request type
              <select className={field} value={requestType} onChange={(e) => { setRequestType(e.target.value as "RETIRE" | "DISPOSE"); setAssetId(""); }}>
                <option value="RETIRE">Retirement — remove from active use</option>
                <option value="DISPOSE">Disposal — permanently dispose of retired asset</option>
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">Asset
              <select required className={field} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">Select asset</option>
                {eligibleAssets.map((a) => <option key={a.id} value={a.id}>{a.assetCode} — {a.assetName} ({a.school.name})</option>)}
              </select>
              {requestType === "DISPOSE" && <span className="mt-1 block text-xs text-gray-500">Only already-retired assets can be selected for disposal.</span>}
            </label>
            <label className="text-sm font-medium text-gray-700 md:col-span-2">Justification
              <textarea required minLength={5} maxLength={1000} rows={3} className={field} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain the condition, reason and operational justification." />
            </label>
            <label className="text-sm font-medium text-gray-700 md:col-span-2">Evidence / supporting document reference
              <textarea maxLength={1000} rows={2} className={field} value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} placeholder="Record inspection report, approval memo or evidence reference." />
            </label>
            <div className="md:col-span-2"><button disabled={saving || eligibleAssets.length === 0} className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Submitting..." : "Submit for review"}</button></div>
          </form>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Lifecycle request register</h2>
          {loading ? <p className="py-8 text-center text-gray-500">Loading requests...</p> : requests.length === 0 ? <p className="py-8 text-center text-gray-500">No retirement or disposal requests recorded.</p> : (
            <div className="space-y-4">
              {requests.map((r) => <article key={r.id} className="rounded-lg border border-gray-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-gray-900">{r.asset.assetCode} — {r.asset.assetName}</h3>
                    <p className="text-sm text-gray-600">{r.asset.school.name} · {r.requestType} · Requested by {r.requestedBy.fullName}</p>
                    <p className="mt-2 text-sm text-gray-700">{r.reason}</p>
                    {r.evidenceNote && <p className="mt-1 text-xs text-gray-500">Evidence: {r.evidenceNote}</p>}
                    {r.reviewNote && <p className="mt-1 text-sm text-gray-600">Review: {r.reviewNote}</p>}
                    {r.reviewedBy && <p className="mt-1 text-xs text-gray-500">Reviewed by {r.reviewedBy.fullName}</p>}
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${r.status === "APPROVED" ? "bg-green-100 text-green-800" : r.status === "REJECTED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{r.status}</span>
                </div>
                {r.status === "SUBMITTED" && r.requestedBy.id !== currentUserId && <div className="mt-4 space-y-2 border-t border-gray-100 pt-3">
                  <label className="block text-xs font-medium text-gray-600">Review note (required)
                    <textarea className={field} rows={2} value={reviewNotes[r.id] || ""} onChange={(e) => setReviewNotes({ ...reviewNotes, [r.id]: e.target.value })} placeholder="Record review findings and decision rationale." />
                  </label>
                  <div className="flex gap-2">
                    <button disabled={(reviewNotes[r.id] || "").trim().length < 3} onClick={() => void review(r.id, "APPROVE")} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Approve</button>
                    <button disabled={(reviewNotes[r.id] || "").trim().length < 3} onClick={() => void review(r.id, "REJECT")} className="rounded-lg border border-red-600 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-40">Reject</button>
                  </div>
                </div>}
              </article>)}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
