
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type School = {
  id: string;
  name: string;
  schoolCode: string;
  lga?: { name: string };
};

type Asset = {
  id: string;
  assetCode: string;
  assetName: string;
  category: string;
  description?: string | null;
  schoolId: string;
  quantity: number;
  acquisitionCost?: string | number | null;
  acquisitionDate?: string | null;
  condition: string;
  status: string;
  location?: string | null;
  serialNumber?: string | null;
  supplier?: string | null;
  remarks?: string | null;
  school: School;
};

const categories = [
  "FURNITURE",
  "ICT EQUIPMENT",
  "LABORATORY EQUIPMENT",
  "LEARNING MATERIALS",
  "SPORTS EQUIPMENT",
  "INFRASTRUCTURE",
  "UTILITIES",
  "VEHICLES",
  "OTHER",
];

const conditions = ["GOOD", "FAIR", "POOR", "DAMAGED"];
const statuses = ["ACTIVE", "UNDER MAINTENANCE", "RETIRED", "DISPOSED"];

const emptyForm = {
  assetCode: "",
  assetName: "",
  category: "FURNITURE",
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
};

export default function SchoolAssetsPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [filterSchool, setFilterSchool] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [assetResponse, schoolResponse] = await Promise.all([
        fetch("/api/school-assets"),
        fetch("/api/schools"),
      ]);

      if (!assetResponse.ok || !schoolResponse.ok) {
        throw new Error("Unable to load school assets or schools.");
      }

      const assetData = await assetResponse.json();
      const schoolData = await schoolResponse.json();

      setAssets(Array.isArray(assetData) ? assetData : []);
      setSchools(Array.isArray(schoolData) ? schoolData : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load records."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredAssets = useMemo(() => {
    return assets.filter((asset) => {
      const matchesSearch =
        !search ||
        asset.assetCode.toLowerCase().includes(search.toLowerCase()) ||
        asset.assetName.toLowerCase().includes(search.toLowerCase());

      return (
        matchesSearch &&
        (!filterSchool || asset.schoolId === filterSchool) &&
        (!filterCategory || asset.category === filterCategory) &&
        (!filterStatus || asset.status === filterStatus)
      );
    });
  }, [assets, search, filterSchool, filterCategory, filterStatus]);

  const totalQuantity = assets.reduce(
    (sum, asset) => sum + asset.quantity,
    0
  );

  const totalValue = assets.reduce(
    (sum, asset) =>
      sum + Number(asset.acquisitionCost || 0) * asset.quantity,
    0
  );

  const activeAssets = assets.filter(
    (asset) => asset.status === "ACTIVE"
  ).length;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/school-assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Asset registration failed.");
      }

      setMessage("School asset registered successfully.");
      setForm(emptyForm);
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to register asset."
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-600";

  return (
    <main className="min-h-screen bg-gray-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">
              AGILE-PMIS | Zamfara State
            </p>
            <h1 className="mt-1 text-2xl font-bold text-gray-900 md:text-3xl">
              School Assets Management
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Register, monitor and manage educational assets across schools.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <a href="/school-assets/movements" className="rounded-lg border border-blue-700 px-5 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50">Asset Transfers & History</a>
            <a href="/school-assets/lifecycle" className="rounded-lg border border-amber-600 px-5 py-3 text-sm font-semibold text-amber-700 hover:bg-amber-50">Retirement & Disposal</a>
            <a href="/school-assets/reports" className="rounded-lg border border-indigo-700 px-5 py-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">Inventory Reports</a>
            <a href="/school-assets/maintenance-history" className="rounded-lg border border-orange-700 px-5 py-3 text-sm font-semibold text-orange-700 hover:bg-orange-50">Maintenance History</a>
            <a href="/school-assets/inspections" className="rounded-lg border border-teal-700 px-5 py-3 text-sm font-semibold text-teal-700 hover:bg-teal-50">Condition Inspections</a>
            <button
            onClick={() => {
              setError("");
              setMessage("");
              setShowForm(!showForm);
            }}
            className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800"
          >
            {showForm ? "Close Form" : "+ Register New Asset"}
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {message}
          </div>
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Asset Records", value: assets.length },
            { label: "Total Quantity", value: totalQuantity },
            { label: "Active Asset Records", value: activeAssets },
            {
              label: "Estimated Acquisition Value",
              value: `₦${totalValue.toLocaleString("en-NG", {
                maximumFractionDigits: 2,
              })}`,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
            >
              <p className="text-sm text-gray-500">{item.label}</p>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {item.value}
              </p>
            </div>
          ))}
        </section>

        {showForm && (
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-5 text-xl font-bold text-gray-900">
              Register School Asset
            </h2>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="text-sm font-medium text-gray-700">
                  Asset Code *
                  <input
                    className={inputClass}
                    required
                    value={form.assetCode}
                    onChange={(e) =>
                      setForm({ ...form, assetCode: e.target.value })
                    }
                    placeholder="e.g. AST-GUS-001"
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Asset Name *
                  <input
                    className={inputClass}
                    required
                    value={form.assetName}
                    onChange={(e) =>
                      setForm({ ...form, assetName: e.target.value })
                    }
                    placeholder="e.g. Desktop Computer"
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Category *
                  <select
                    className={inputClass}
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium text-gray-700">
                  School *
                  <select
                    className={inputClass}
                    required
                    value={form.schoolId}
                    onChange={(e) =>
                      setForm({ ...form, schoolId: e.target.value })
                    }
                  >
                    <option value="">Select school</option>
                    {schools.map((school) => (
                      <option key={school.id} value={school.id}>
                        {school.name} ({school.schoolCode})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Quantity *
                  <input
                    className={inputClass}
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={form.quantity}
                    onChange={(e) =>
                      setForm({ ...form, quantity: e.target.value })
                    }
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Acquisition Cost per Unit (₦)
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.acquisitionCost}
                    onChange={(e) =>
                      setForm({ ...form, acquisitionCost: e.target.value })
                    }
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Acquisition Date
                  <input
                    className={inputClass}
                    type="date"
                    value={form.acquisitionDate}
                    onChange={(e) =>
                      setForm({ ...form, acquisitionDate: e.target.value })
                    }
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Condition
                  <select
                    className={inputClass}
                    value={form.condition}
                    onChange={(e) =>
                      setForm({ ...form, condition: e.target.value })
                    }
                  >
                    {conditions.map((condition) => (
                      <option key={condition}>{condition}</option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Operational Status
                  <select
                    className={inputClass}
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value })
                    }
                  >
                    {statuses.map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Physical Location
                  <input
                    className={inputClass}
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="e.g. ICT Laboratory"
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Serial Number
                  <input
                    className={inputClass}
                    value={form.serialNumber}
                    onChange={(e) =>
                      setForm({ ...form, serialNumber: e.target.value })
                    }
                  />
                </label>

                <label className="text-sm font-medium text-gray-700">
                  Supplier
                  <input
                    className={inputClass}
                    value={form.supplier}
                    onChange={(e) =>
                      setForm({ ...form, supplier: e.target.value })
                    }
                  />
                </label>
              </div>

              <label className="block text-sm font-medium text-gray-700">
                Description
                <textarea
                  className={inputClass}
                  rows={2}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                />
              </label>

              <label className="block text-sm font-medium text-gray-700">
                Remarks
                <textarea
                  className={inputClass}
                  rows={2}
                  value={form.remarks}
                  onChange={(e) =>
                    setForm({ ...form, remarks: e.target.value })
                  }
                />
              </label>

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-700 px-6 py-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Asset"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setForm(emptyForm);
                  }}
                  className="rounded-lg border border-gray-300 px-6 py-3 font-semibold text-gray-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">
            Asset Register
          </h2>

          <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              className={inputClass}
              placeholder="Search asset code or name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <select
              className={inputClass}
              value={filterSchool}
              onChange={(e) => setFilterSchool(e.target.value)}
            >
              <option value="">All Schools</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name}
                </option>
              ))}
            </select>

            <select
              className={inputClass}
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>

            <select
              className={inputClass}
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="">All Statuses</option>
              {statuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <p className="py-8 text-center text-gray-500">
              Loading school assets...
            </p>
          ) : filteredAssets.length === 0 ? (
            <p className="py-10 text-center text-gray-500">
              No school assets found. Register your first asset to get started.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    {[
                      "Asset Code",
                      "Asset Name",
                      "Category",
                      "School",
                      "Quantity",
                      "Condition",
                      "Status",
                    ].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-semibold">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {filteredAssets.map((asset) => (
                    <tr key={asset.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-blue-700">
                       <a
  href={`/school-assets/${asset.id}`}
  className="text-blue-700 hover:underline font-medium"
>
  {asset.assetCode}
</a>
                      </td>
                      <td className="px-4 py-3 text-gray-900">
                        {asset.assetName}
                      </td>
                      <td className="px-4 py-3">{asset.category}</td>
                      <td className="px-4 py-3">{asset.school.name}</td>
                      <td className="px-4 py-3">{asset.quantity}</td>
                      <td className="px-4 py-3">{asset.condition}</td>
                      <td className="px-4 py-3">{asset.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="text-center text-xs text-gray-500">
          AGILE-PMIS | School Assets Management | Zamfara State
        </footer>
      </div>
    </main>
  );
}
