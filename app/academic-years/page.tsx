
"use client";

import { useEffect, useState, type FormEvent } from "react";

type AcademicYear = {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  active: boolean;
};

export default function AcademicYearsPage() {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadYears() {
    try {
      const response = await fetch("/api/academic-years");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load academic years.");
      }

      setYears(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load academic years."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadYears();
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/academic-years", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          startDate: startDate || null,
          endDate: endDate || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to register academic year.");
      }

      setMessage("Academic year registered successfully!");
      setName("");
      setStartDate("");
      setEndDate("");

      await loadYears();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Registration failed."
      );
    } finally {
      setSaving(false);
    }
  }

  async function activateYear(id: string) {
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/academic-years/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ active: true }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to activate academic year.");
      }

      setMessage("Academic year activated successfully!");
      await loadYears();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Activation failed."
      );
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-6xl">

        <h1 className="text-3xl font-bold text-slate-900">
          Academic Year Management
        </h1>

        <p className="mt-2 text-slate-600">
          AGILE-PMIS | Zamfara State
        </p>

        <section className="mt-6 rounded-xl bg-white p-6 shadow">
          <h2 className="text-xl font-semibold text-slate-800">
            Register New Academic Year
          </h2>

          <form
            onSubmit={handleSubmit}
            className="mt-5 grid gap-4 md:grid-cols-2"
          >
            <div>
              <label className="mb-1 block text-sm font-medium">
                Academic Year *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Example: 2026/2027"
                className="w-full rounded-lg border p-3"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border p-3"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border p-3"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-blue-700 p-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Register Academic Year"}
              </button>
            </div>
          </form>

          {message && (
            <p className="mt-4 rounded-lg bg-green-100 p-3 text-green-800">
              {message}
            </p>
          )}

          {error && (
            <p className="mt-4 rounded-lg bg-red-100 p-3 text-red-800">
              {error}
            </p>
          )}
        </section>

        <section className="mt-6 rounded-xl bg-white p-6 shadow">
          <h2 className="text-xl font-semibold text-slate-800">
            Registered Academic Years
          </h2>

          <p className="mt-2 text-2xl font-bold text-blue-700">
            {loading ? "Loading..." : `${years.length} Academic Years`}
          </p>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b bg-slate-50">
                  <th className="p-3">Academic Year</th>
                  <th className="p-3">Start Date</th>
                  <th className="p-3">End Date</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>

              <tbody>
                {years.map((year) => (
                  <tr key={year.id} className="border-b">
                    <td className="p-3 font-medium">{year.name}</td>
                    <td className="p-3">
                      {year.startDate
                        ? new Date(year.startDate).toLocaleDateString()
                        : "-"}
                    </td>
                    <td className="p-3">
                      {year.endDate
                        ? new Date(year.endDate).toLocaleDateString()
                        : "-"}
                    </td>
                    <td className="p-3">
                      {year.active ? (
                        <span className="rounded-lg bg-green-100 px-3 py-1 text-green-800">
                          Active
                        </span>
                      ) : (
                        <span className="rounded-lg bg-slate-100 px-3 py-1 text-slate-700">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {!year.active && (
                        <button
                          type="button"
                          onClick={() => activateYear(year.id)}
                          className="rounded-lg bg-blue-700 px-3 py-2 text-white hover:bg-blue-800"
                        >
                          Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}

                {!loading && years.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="p-5 text-center text-slate-500"
                    >
                      No academic years registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

      </div>
    </main>
  );
}
