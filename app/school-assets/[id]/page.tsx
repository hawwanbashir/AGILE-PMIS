
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

type SchoolAsset = {
  id: string;
  schoolId: string;
  assetCode: string;
  assetName: string;
  category: string;
  description?: string | null;
  quantity: number;
  acquisitionCost?: number | string | null;
  acquisitionDate?: string | null;
  condition: string;
  status: string;
  location?: string | null;
  serialNumber?: string | null;
  supplier?: string | null;
  remarks?: string | null;
  school?: {
    name: string;
    schoolCode: string;
  };
};

export default function SchoolAssetDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [asset, setAsset] = useState<SchoolAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [isEditing, setIsEditing] = useState(false);
const [saving, setSaving] = useState(false);
const [saveError, setSaveError] = useState("");
const [form, setForm] = useState({
  assetCode: "",
  assetName: "",
  category: "",
  description: "",
  schoolId: "",
  quantity: "1",
  acquisitionCost: "",
  acquisitionDate: "",
  condition: "GOOD",
  status: "ACTIVE",
  location: "",
  serialNumber: "",
  supplier: "",
  remarks: "",
});

  useEffect(() => {
    async function loadAsset() {
      try {
        const response = await fetch("/api/school-assets");

        if (!response.ok) {
          throw new Error("Unable to load school assets.");
        }

        const data = await response.json();

        const selectedAsset = Array.isArray(data)
          ? data.find((item: SchoolAsset) => item.id === id)
          : null;

        if (!selectedAsset) {
          throw new Error("School asset not found.");
        }

        setAsset(selectedAsset);
      
        setForm({
  assetCode: selectedAsset.assetCode,
  assetName: selectedAsset.assetName,
  category: selectedAsset.category,
  description: selectedAsset.description || "",
  schoolId: selectedAsset.schoolId,
  quantity: String(selectedAsset.quantity),
  acquisitionCost:
    selectedAsset.acquisitionCost == null
      ? ""
      : String(selectedAsset.acquisitionCost),
  acquisitionDate: selectedAsset.acquisitionDate
    ? selectedAsset.acquisitionDate.slice(0, 10)
    : "",
  condition: selectedAsset.condition,
  status: selectedAsset.status,
  location: selectedAsset.location || "",
  serialNumber: selectedAsset.serialNumber || "",
  supplier: selectedAsset.supplier || "",
  remarks: selectedAsset.remarks || "",
});

      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load asset details."
        );
      } finally {
        setLoading(false);
      }
    }

    if (id) loadAsset();
  }, [id]);

  const formatMoney = (value?: number | string | null) =>
    value == null
      ? "Not provided"
      : `₦${Number(value).toLocaleString("en-NG")}`;

  const formatDate = (value?: string | null) =>
    value
      ? new Date(value).toLocaleDateString("en-NG")
      : "Not provided";

    async function handleSaveChanges(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setSaving(true);
  setSaveError("");

  try {
    const response = await fetch(`/api/school-assets/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(form),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Unable to update asset.");
    }

    setAsset(result);
    setIsEditing(false);
  } catch (err) {
    setSaveError(
      err instanceof Error ? err.message : "Unable to update asset."
    );
  } finally {
    setSaving(false);
  }
}

  if (loading) {
    return <main className="p-8 text-center">Loading asset details...</main>;
  }

  if (error || !asset) {
    return (
      <main className="max-w-4xl mx-auto p-8">
        <p className="text-red-600">{error || "Asset not found."}</p>
        <button
          onClick={() => router.push("/school-assets")}
          className="mt-4 rounded bg-blue-700 px-5 py-2 text-white"
        >
          Back to Asset Register
        </button>
      </main>
    );
  }

  const details = [
    ["Asset Code", asset.assetCode],
    ["Asset Name", asset.assetName],
    ["Category", asset.category],
    ["School", asset.school?.name || "Not provided"],
    ["School Code", asset.school?.schoolCode || "Not provided"],
    ["Quantity", asset.quantity.toLocaleString("en-NG")],
    ["Acquisition Cost", formatMoney(asset.acquisitionCost)],
    ["Total Acquisition Value", formatMoney(
      Number(asset.acquisitionCost || 0) * asset.quantity
    )],
    ["Acquisition Date", formatDate(asset.acquisitionDate)],
    ["Condition", asset.condition],
    ["Operational Status", asset.status],
    ["Physical Location", asset.location || "Not provided"],
    ["Serial Number", asset.serialNumber || "Not provided"],
    ["Supplier", asset.supplier || "Not provided"],
  ];

  return (
    <main className="min-h-screen bg-gray-100 px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <button
          onClick={() => router.push("/school-assets")}
          className="mb-6 rounded-lg border bg-white px-4 py-2 text-blue-700 hover:bg-gray-50"
        >
          ← Back to Asset Register
        </button>

{isEditing && (
  <section className="mb-6 rounded-xl bg-white p-6 shadow-sm">
    <h2 className="mb-5 text-xl font-bold">Edit School Asset</h2>

    <form onSubmit={handleSaveChanges} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          ["Asset Code", "assetCode"],
          ["Asset Name", "assetName"],
          ["Category", "category"],
          ["Quantity", "quantity"],
          ["Acquisition Cost", "acquisitionCost"],
          ["Acquisition Date", "acquisitionDate"],
          ["Condition", "condition"],
          ["Operational Status", "status"],
          ["Physical Location", "location"],
          ["Serial Number", "serialNumber"],
          ["Supplier", "supplier"],
        ].map(([label, field]) => (
          <label key={field} className="text-sm font-medium">
            {label}
            <input
              className="mt-1 w-full rounded-lg border p-3"
              type={field === "quantity" || field === "acquisitionCost"
                ? "number"
                : field === "acquisitionDate"
                ? "date"
                : "text"}
              value={form[field as keyof typeof form]}
              onChange={(e) =>
                setForm({ ...form, [field]: e.target.value })
              }
            />
          </label>
        ))}
      </div>

      <label className="block text-sm font-medium">
        Description
        <textarea
          className="mt-1 w-full rounded-lg border p-3"
          rows={3}
          value={form.description}
          onChange={(e) =>
            setForm({ ...form, description: e.target.value })
          }
        />
      </label>

      <label className="block text-sm font-medium">
        Remarks
        <textarea
          className="mt-1 w-full rounded-lg border p-3"
          rows={3}
          value={form.remarks}
          onChange={(e) =>
            setForm({ ...form, remarks: e.target.value })
          }
        />
      </label>

      <input type="hidden" value={form.schoolId} />

      {saveError && (
        <p className="text-sm text-red-600">{saveError}</p>
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-blue-700 px-5 py-3 text-white"
        >
          {saving ? "Saving..." : "Save Changes"}
        </button>

        <button
          type="button"
          onClick={() => setIsEditing(false)}
          className="rounded-lg border px-5 py-3"
        >
          Cancel
        </button>
      </div>
    </form>
  </section>
)}

        <section className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-blue-700">
            AGILE-PMIS | ZAMFARA STATE
          </p>

          <h1 className="mt-2 text-2xl font-bold text-gray-900">
            School Asset Details
          </h1>

          <p className="mt-1 text-gray-500">
            Complete information and inventory record for this school asset.
          </p>

          <div className="mt-6 rounded-lg bg-blue-50 p-4">
            <p className="text-sm text-gray-500">Asset Identification Code</p>
            <p className="mt-1 text-xl font-bold text-blue-800">
              {asset.assetCode}
            </p>
          </div>

          <h2 className="mb-4 mt-8 text-lg font-semibold">
            Asset Information
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label} className="rounded-lg border p-4">
                <p className="text-sm text-gray-500">{label}</p>
                <p className="mt-1 font-medium text-gray-900">{value}</p>
              </div>
            ))}
          </div>

          <h2 className="mb-3 mt-8 text-lg font-semibold">Description</h2>
          <div className="rounded-lg border p-4 text-gray-700">
            {asset.description || "No description provided."}
          </div>

          <h2 className="mb-3 mt-8 text-lg font-semibold">Remarks</h2>
          <div className="rounded-lg border p-4 text-gray-700">
            {asset.remarks || "No remarks provided."}
          </div>

<button
  onClick={() => setIsEditing(true)}
  className="mr-3 rounded-lg bg-amber-500 px-5 py-3 font-medium text-white hover:bg-amber-600"
>
  Edit Asset
</button>

          <div className="mt-8">
            <button
              onClick={() => router.push("/school-assets")}
              className="rounded-lg bg-blue-700 px-5 py-3 font-medium text-white hover:bg-blue-800"
            >
              Return to Asset Register
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
