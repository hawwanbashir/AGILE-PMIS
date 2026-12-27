
"use client";

import { useEffect, useState } from "react";

type School = {
  id: string;
  name: string;
  schoolCode: string;
  lga?: { name: string };
};

type SchoolClass = {
  id: string;
  schoolId: string;
  className: string;
  level: string | null;
  sortOrder: number;
  active: boolean;
};

const templates = [
  {
    name: "Nursery School",
    classes: ["Nursery 1", "Nursery 2", "Nursery 3"],
    level: "Early Years",
  },
  {
    name: "Primary School",
    classes: [
      "Primary 1",
      "Primary 2",
      "Primary 3",
      "Primary 4",
      "Primary 5",
      "Primary 6",
    ],
    level: "Primary",
  },
  {
    name: "Junior Secondary",
    classes: ["JSS 1", "JSS 2", "JSS 3"],
    level: "Junior Secondary",
  },
  {
    name: "Senior Secondary",
    classes: ["SS 1", "SS 2", "SS 3"],
    level: "Senior Secondary",
  },
  {
    name: "Combined Primary and Secondary",
    classes: [
      "Primary 1",
      "Primary 2",
      "Primary 3",
      "Primary 4",
      "Primary 5",
      "Primary 6",
      "JSS 1",
      "JSS 2",
      "JSS 3",
      "SS 1",
      "SS 2",
      "SS 3",
    ],
    level: "Combined",
  },
];

export default function SchoolClassesPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedSchool, setSelectedSchool] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [className, setClassName] = useState("");
  const [level, setLevel] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [editingId, setEditingId] = useState<string | null>(null);

  async function loadSchools() {
    try {
      const response = await fetch("/api/schools");
      if (!response.ok) throw new Error("Unable to load schools.");

      const data = await response.json();
      const schoolList = Array.isArray(data)
        ? data
        : data.schools ?? [];

      setSchools(schoolList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load schools."
      );
    }
  }

  async function loadClasses(schoolId: string) {
    if (!schoolId) {
      setClasses([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/school-classes?schoolId=${encodeURIComponent(schoolId)}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load classes.");
      }

      setClasses(data.classes ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load classes."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSchools();
  }, []);

  useEffect(() => {
    loadClasses(selectedSchool);
  }, [selectedSchool]);

  function resetForm() {
    setClassName("");
    setLevel("");
    setSortOrder("0");
    setEditingId(null);
  }

  async function saveClass() {
    setMessage("");
    setError("");

    if (!selectedSchool || !className.trim()) {
      setError("Select a school and enter a class name.");
      return;
    }

    const order = Number(sortOrder);

    if (!Number.isInteger(order) || order < 0) {
      setError("Display order must be a non-negative integer.");
      return;
    }

    try {
      const url = editingId
        ? `/api/school-classes/${editingId}`
        : "/api/school-classes";

      const response = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingId
            ? {
                className: className.trim(),
                level: level || null,
                sortOrder: order,
              }
            : {
                schoolId: selectedSchool,
                className: className.trim(),
                level: level || null,
                sortOrder: order,
              }
        ),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to save class.");
      }

      setMessage(data.message);
      resetForm();
      await loadClasses(selectedSchool);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save class."
      );
    }
  }

  async function applyTemplate(template: (typeof templates)[number]) {
    if (!selectedSchool) {
      setError("Select a school before applying a template.");
      return;
    }

    const confirmed = window.confirm(
      `Add ${template.classes.length} classes from ${template.name}? Existing classes will not be deleted.`
    );

    if (!confirmed) return;

    setError("");
    setMessage("");

    const existingNames = new Set(
      classes.map((item) => item.className.toLowerCase())
    );

    const newClasses = template.classes.filter(
      (name) => !existingNames.has(name.toLowerCase())
    );

    if (newClasses.length === 0) {
      setMessage("All classes in this template already exist.");
      return;
    }

    setLoading(true);

    try {
      const results = await Promise.all(
        newClasses.map((name, index) =>
          fetch("/api/school-classes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              schoolId: selectedSchool,
              className: name,
              level: template.level,
              sortOrder: classes.length + index + 1,
            }),
          })
        )
      );

      const failed = results.filter((result) => !result.ok).length;

      await loadClasses(selectedSchool);

      setMessage(
        failed === 0
          ? `${newClasses.length} classes added successfully.`
          : `${newClasses.length - failed} classes added. ${failed} could not be added.`
      );
    } catch {
      setError("An error occurred while applying the template.");
    } finally {
      setLoading(false);
    }
  }

  async function toggleClass(item: SchoolClass) {
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/school-classes/${item.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: !item.active }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to update class.");
      }

      setMessage(
        `${item.className} ${item.active ? "deactivated" : "activated"}.`
      );

      await loadClasses(selectedSchool);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update class."
      );
    }
  }

  function editClass(item: SchoolClass) {
    setEditingId(item.id);
    setClassName(item.className);
    setLevel(item.level ?? "");
    setSortOrder(String(item.sortOrder));
    setMessage("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const activeClasses = classes.filter((item) => item.active).length;
  const inactiveClasses = classes.length - activeClasses;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="rounded-xl bg-slate-900 p-6 text-white">
          <p className="text-sm font-medium text-blue-200">
            AGILE-PMIS / EDUCATION MANAGEMENT
          </p>
          <h1 className="mt-2 text-2xl font-bold text-white md:text-3xl">
            School Class Management
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Configure, organise and manage classes independently
            for every registered school.
          </p>
        </header>

        {message && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-800">
            {message}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
            {error}
          </div>
        )}

        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-slate-800">
            1. Select School
          </h2>

          <select
            value={selectedSchool}
            onChange={(event) => setSelectedSchool(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-800"
          >
            <option value="">Choose a registered school</option>
            {schools.map((school) => (
              <option key={school.id} value={school.id}>
                {school.name} ({school.schoolCode})
              </option>
            ))}
          </select>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Classes</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {classes.length}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Active Classes</p>
            <p className="mt-2 text-3xl font-bold text-green-700">
              {activeClasses}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Inactive Classes</p>
            <p className="mt-2 text-3xl font-bold text-slate-500">
              {inactiveClasses}
            </p>
          </div>
        </section>

        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-800">
            2. Quick Class Templates
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Add a ready-made structure to the selected school.
            Existing classes will be retained.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((template) => (
              <div
                key={template.name}
                className="rounded-lg border border-slate-200 p-4"
              >
                <h3 className="font-semibold text-slate-800">
                  {template.name}
                </h3>
                <p className="my-2 text-sm text-slate-500">
                  {template.classes.length} classes
                </p>
                <button
                  type="button"
                  disabled={!selectedSchool || loading}
                  onClick={() => applyTemplate(template)}
                  className="w-full rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Apply Template
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-800">
            3. {editingId ? "Edit Class" : "Add Custom Class"}
          </h2>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Class Name
              </label>
              <input
                value={className}
                onChange={(event) => setClassName(event.target.value)}
                placeholder="e.g. Primary 1, JSS 1, Basic 4"
                className="w-full rounded-lg border p-3"
                disabled={!selectedSchool}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Education Level
              </label>
              <input
                value={level}
                onChange={(event) => setLevel(event.target.value)}
                placeholder="e.g. Primary, Junior Secondary"
                className="w-full rounded-lg border p-3"
                disabled={!selectedSchool}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Display Order
              </label>
              <input
                type="number"
                min="0"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className="w-full rounded-lg border p-3"
                disabled={!selectedSchool}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={saveClass}
              disabled={!selectedSchool}
              className="rounded-lg bg-blue-700 px-5 py-3 font-medium text-white hover:bg-blue-800 disabled:bg-slate-300"
            >
              {editingId ? "Save Changes" : "Add Class"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border px-5 py-3 font-medium text-slate-700"
              >
                Cancel Editing
              </button>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div className="border-b p-5">
            <h2 className="text-lg font-semibold text-slate-800">
              4. Configured School Classes
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Edit, reorder or change the activation status of each class.
            </p>
          </div>

          {!selectedSchool ? (
            <p className="p-8 text-center text-slate-500">
              Select a school to view its classes.
            </p>
          ) : loading ? (
            <p className="p-8 text-center text-slate-500">
              Loading school classes...
            </p>
          ) : classes.length === 0 ? (
            <p className="p-8 text-center text-slate-500">
              No classes configured yet. Apply a template or add a custom class.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="p-4">Order</th>
                    <th className="p-4">Class Name</th>
                    <th className="p-4">Education Level</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {classes.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="p-4">{item.sortOrder}</td>
                      <td className="p-4 font-medium text-slate-900">
                        {item.className}
                      </td>
                      <td className="p-4">{item.level || "Not specified"}</td>
                      <td className="p-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            item.active
                              ? "bg-green-100 text-green-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {item.active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => editClass(item)}
                            className="rounded-md border px-3 py-1.5 text-blue-700 hover:bg-blue-50"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleClass(item)}
                            className={`rounded-md border px-3 py-1.5 ${
                              item.active
                                ? "text-red-700 hover:bg-red-50"
                                : "text-green-700 hover:bg-green-50"
                            }`}
                          >
                            {item.active ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
