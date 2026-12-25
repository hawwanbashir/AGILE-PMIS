
"use client";

import { useEffect, useState, type FormEvent } from "react";

type School = {
  id: string;
  name: string;
  schoolCode: string;
  lga: { name: string };
};

type AcademicYear = {
  id: string;
  name: string;
  active: boolean;
};

type ClassEnrolment = {
  schoolClassId: string;
  className: string;
  level: string | null;
  maleStudents: number;
  femaleStudents: number;
  totalStudents: number;
};

type PopulationForm = {
  maleStudents: number;
  femaleStudents: number;
  maleTeachers: number;
  femaleTeachers: number;
  qualifiedTeachers: number;
  unqualifiedTeachers: number;
  totalClassrooms: number;
  functionalClassrooms: number;
  damagedClassrooms: number;
  waterAvailable: boolean;
  electricityAvailable: boolean;
  toiletsAvailable: boolean;
  safetyFenceAvailable: boolean;
};

const emptyForm: PopulationForm = {
  maleStudents: 0,
  femaleStudents: 0,
  maleTeachers: 0,
  femaleTeachers: 0,
  qualifiedTeachers: 0,
  unqualifiedTeachers: 0,
  totalClassrooms: 0,
  functionalClassrooms: 0,
  damagedClassrooms: 0,
  waterAvailable: false,
  electricityAvailable: false,
  toiletsAvailable: false,
  safetyFenceAvailable: false,
};

export default function SchoolPopulationPage() {
  const [schools, setSchools] = useState<School[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);

  const [schoolId, setSchoolId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");

  const [form, setForm] = useState<PopulationForm>(emptyForm);
  
const [classEnrolments, setClassEnrolments] = useState<ClassEnrolment[]>([]);
const [classLoading, setClassLoading] = useState(false);
const [classSaving, setClassSaving] = useState(false);
const [classMessage, setClassMessage] = useState("");
const [classError, setClassError] = useState("");

  const [loading, setLoading] = useState(true);
  const [recordLoading, setRecordLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [hasRecord, setHasRecord] = useState(false);

  // Load schools and academic years
  useEffect(() => {
    async function loadData() {
      try {
        const [schoolsResponse, yearsResponse] = await Promise.all([
          fetch("/api/schools"),
          fetch("/api/academic-years"),
        ]);

        if (!schoolsResponse.ok || !yearsResponse.ok) {
          throw new Error("Unable to load schools or academic years.");
        }

        const schoolsData = await schoolsResponse.json();
        const yearsData = await yearsResponse.json();

        setSchools(schoolsData);
        setAcademicYears(yearsData);

        const activeYear = yearsData.find(
          (year: AcademicYear) => year.active
        );

        if (activeYear) {
          setAcademicYearId(activeYear.id);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load data."
        );
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  // Load saved population when school and year are selected
  useEffect(() => {
    if (!schoolId || !academicYearId) {
      setForm(emptyForm);
      setHasRecord(false);
      return;
    }

    let cancelled = false;

    async function loadPopulation() {
      setRecordLoading(true);
      setError("");
      setMessage("");
      setForm(emptyForm);
      setHasRecord(false);

      try {
        const response = await fetch(
          `/api/school-population?schoolId=${encodeURIComponent(
            schoolId
          )}&academicYearId=${encodeURIComponent(academicYearId)}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Unable to load population record.");
        }

        if (cancelled) return;

        if (data) {
          setForm({
            maleStudents: data.maleStudents,
            femaleStudents: data.femaleStudents,
            maleTeachers: data.maleTeachers,
            femaleTeachers: data.femaleTeachers,
            qualifiedTeachers: data.qualifiedTeachers,
            unqualifiedTeachers: data.unqualifiedTeachers,
            totalClassrooms: data.totalClassrooms,
            functionalClassrooms: data.functionalClassrooms,
            damagedClassrooms: data.damagedClassrooms,
            waterAvailable: data.waterAvailable,
            electricityAvailable: data.electricityAvailable,
            toiletsAvailable: data.toiletsAvailable,
            safetyFenceAvailable: data.safetyFenceAvailable ?? false,
          });

          setHasRecord(true);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load population record."
          );
        }
      } finally {
        if (!cancelled) {
          setRecordLoading(false);
        }
      }
    }

    loadPopulation();

    return () => {
      cancelled = true;
    };
  }, [schoolId, academicYearId]);

   // Load configured classes and their enrolment records
  useEffect(() => {
    if (!schoolId || !academicYearId) {
      setClassEnrolments([]);
      return;
    }

    let cancelled = false;

    async function loadClassEnrolments() {
      setClassLoading(true);
      setClassError("");
      setClassMessage("");

      try {
        const response = await fetch(
          `/api/class-enrolment?schoolId=${encodeURIComponent(
            schoolId
          )}&academicYearId=${encodeURIComponent(academicYearId)}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to load class enrolment."
          );
        }

        if (!cancelled) {
          setClassEnrolments(data.records || []);
        }
      } catch (err) {
        if (!cancelled) {
          setClassError(
            err instanceof Error
              ? err.message
              : "Unable to load class enrolment."
          );
        }
      } finally {
        if (!cancelled) {
          setClassLoading(false);
        }
      }
    }

    loadClassEnrolments();

    return () => {
      cancelled = true;
    };
  }, [schoolId, academicYearId]);
 
  function updateNumber(
  
    field: keyof PopulationForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: Math.max(0, Number(value) || 0),
    }));
  }

  function updateBoolean(
    field: keyof PopulationForm,
    value: boolean
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  const totalStudents =
    form.maleStudents + form.femaleStudents;

  const totalTeachers =
    form.maleTeachers + form.femaleTeachers;
    
      function updateClassEnrolment(
    schoolClassId: string,
    field: "maleStudents" | "femaleStudents",
    value: string
  ) {
    const numberValue = Math.max(0, Number(value) || 0);

    setClassEnrolments((previous) =>
      previous.map((item) =>
        item.schoolClassId === schoolClassId
          ? {
              ...item,
              [field]: numberValue,
              totalStudents:
                field === "maleStudents"
                  ? numberValue + item.femaleStudents
                  : item.maleStudents + numberValue,
            }
          : item
      )
    );
  }

 
  async function handleClassEnrolmentSubmit() {
    setClassSaving(true);
    setClassError("");
    setClassMessage("");

    try {
      if (!schoolId || !academicYearId) {
        throw new Error("Please select a school and academic year.");
      }

      if (!hasRecord) {
        throw new Error(
          "Please save the main school population record first."
        );
      }

      if (classEnrolments.length === 0) {
        throw new Error("No configured classes were found.");
      }

      const response = await fetch("/api/class-enrolment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          schoolId,
          academicYearId,
          records: classEnrolments.map((item) => ({
            schoolClassId: item.schoolClassId,
            maleStudents: item.maleStudents,
            femaleStudents: item.femaleStudents,
          })),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to save class enrolment."
        );
      }

      setClassMessage(
        data.message || "Class enrolment saved successfully."
      );
    } catch (err) {
      setClassError(
        err instanceof Error
          ? err.message
          : "Unable to save class enrolment."
      );
    } finally {
      setClassSaving(false);
    }
  }

 
  const selectedSchool = schools.find(
    (school) => school.id === schoolId
  );

  const selectedYear = academicYears.find(
    (year) => year.id === academicYearId
  );

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setSaving(true);
    setError("");
    setMessage("");

    try {
      if (!schoolId || !academicYearId) {
        throw new Error("Please select a school and academic year.");
      }

      if (
        form.functionalClassrooms + form.damagedClassrooms >
        form.totalClassrooms
      ) {
        throw new Error(
          "Functional and damaged classrooms cannot exceed total classrooms."
        );
      }

      if (
        form.qualifiedTeachers + form.unqualifiedTeachers >
        totalTeachers
      ) {
        throw new Error(
          "Qualified and unqualified teachers cannot exceed total teachers."
        );
      }

      const response = await fetch("/api/school-population", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          schoolId,
          academicYearId,
          ...form,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to save population data.");
      }

      setHasRecord(true);
      setMessage(
        data.message || "School population saved successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save population data."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-7xl">

        <h1 className="text-3xl font-bold text-slate-900">
          School Population Management
        </h1>

        <p className="mt-2 text-slate-600">
          AGILE-PMIS | Zamfara State
        </p>

        {/* School and academic year selection */}
        <section className="mt-6 rounded-xl bg-white p-6 shadow">
          <h2 className="text-xl font-semibold text-slate-800">
            Select School and Academic Year
          </h2>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Select School
              </label>

              <select
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                className="w-full rounded-lg border bg-white p-3"
                required
              >
                <option value="">Select registered school</option>

                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name} - {school.lga.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Academic Year
              </label>

              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full rounded-lg border bg-white p-3"
                required
              >
                <option value="">Select academic year</option>

                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name} {year.active ? "(Active)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && (
            <p className="mt-4 text-blue-700">
              Loading schools and academic years...
            </p>
          )}

          {error && (
            <p className="mt-4 rounded-lg bg-red-100 p-3 text-red-800">
              {error}
            </p>
          )}
        </section>

        {/* Population entry form */}
        {schoolId && academicYearId && (
          <form onSubmit={handleSubmit}>

            {recordLoading ? (
              <p className="mt-6 rounded-lg bg-blue-50 p-4 text-blue-800">
                Loading saved population information...
              </p>
            ) : (
              <>
                {/* Student enrolment */}
                <section className="mt-6 rounded-xl bg-white p-6 shadow">
                  <h2 className="text-xl font-semibold text-slate-800">
                    1. Student Enrolment
                  </h2>

                  <div className="mt-5 grid gap-4 md:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        Male Students
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={form.maleStudents}
                        onChange={(e) =>
                          updateNumber("maleStudents", e.target.value)
                        }
                        className="w-full rounded-lg border p-3"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        Female Students
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={form.femaleStudents}
                        onChange={(e) =>
                          updateNumber("femaleStudents", e.target.value)
                        }
                        className="w-full rounded-lg border p-3"
                      />
                    </div>

                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-sm text-blue-800">
                        Total Students
                      </p>
                      <p className="mt-1 text-2xl font-bold text-blue-900">
                        {totalStudents.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </section>

                {/* Teacher statistics */}
                <section className="mt-6 rounded-xl bg-white p-6 shadow">
                  <h2 className="text-xl font-semibold text-slate-800">
                    2. Teacher Statistics
                  </h2>

                  <div className="mt-5 grid gap-4 md:grid-cols-3">
                    {[
                      ["Male Teachers", "maleTeachers"],
                      ["Female Teachers", "femaleTeachers"],
                      ["Qualified Teachers", "qualifiedTeachers"],
                      ["Unqualified Teachers", "unqualifiedTeachers"],
                    ].map(([label, field]) => (
                      <div key={field}>
                        <label className="mb-1 block text-sm font-medium">
                          {label}
                        </label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={form[field as keyof PopulationForm] as number}
                          onChange={(e) =>
                            updateNumber(
                              field as keyof PopulationForm,
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border p-3"
                        />
                      </div>
                    ))}

                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-sm text-blue-800">
                        Total Teachers
                      </p>
                      <p className="text-2xl font-bold text-blue-900">
                        {totalTeachers.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </section>

                {/* Classroom conditions */}
                <section className="mt-6 rounded-xl bg-white p-6 shadow">
                  <h2 className="text-xl font-semibold text-slate-800">
                    3. Classroom Conditions
                  </h2>

                  <div className="mt-5 grid gap-4 md:grid-cols-3">
                    {[
                      ["Total Classrooms", "totalClassrooms"],
                      ["Functional Classrooms", "functionalClassrooms"],
                      ["Damaged Classrooms", "damagedClassrooms"],
                    ].map(([label, field]) => (
                      <div key={field}>
                        <label className="mb-1 block text-sm font-medium">
                          {label}
                        </label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={form[field as keyof PopulationForm] as number}
                          onChange={(e) =>
                            updateNumber(
                              field as keyof PopulationForm,
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border p-3"
                        />
                      </div>
                    ))}
                  </div>
                </section>

                {/* School facilities */}
                <section className="mt-6 rounded-xl bg-white p-6 shadow">
                  <h2 className="text-xl font-semibold text-slate-800">
                    4. School Facilities
                  </h2>

                  <div className="mt-5 grid gap-4 md:grid-cols-3">
                    {[
                      ["Water Available", "waterAvailable"],
                      ["Electricity Available", "electricityAvailable"],
                      ["Toilets Available", "toiletsAvailable"],
                      ["School Safety Fence", "safetyFenceAvailable"],
                    ].map(([label, field]) => (
                      <label
                        key={field}
                        className="flex items-center gap-3 rounded-lg border p-4"
                      >
                        <input
                          type="checkbox"
                          checked={form[field as keyof PopulationForm] as boolean}
                          onChange={(e) =>
                            updateBoolean(
                              field as keyof PopulationForm,
                              e.target.checked
                            )
                          }
                          className="h-5 w-5"
                        />
                        <span className="font-medium">{label}</span>
                      </label>
                    ))}
                  </div>
                </section>

                {/* Summary */}
                <section className="mt-6 rounded-xl bg-blue-50 p-6">
                  <h2 className="font-semibold text-blue-900">
                    Population Summary
                  </h2>

                  <div className="mt-3 grid gap-4 md:grid-cols-3">
                    <p className="text-blue-800">
                      Total Students: <strong>{totalStudents}</strong>
                    </p>
                    <p className="text-blue-800">
                      Total Teachers: <strong>{totalTeachers}</strong>
                    </p>
                    <p className="text-blue-800">
                      Total Classrooms: <strong>{form.totalClassrooms}</strong>
                    </p>
                  </div>
                </section>

                {/* Save */}
                <div className="mt-6">
                  <button
                    type="submit"
                    disabled={saving || loading}
                    className="w-full rounded-lg bg-blue-700 p-4 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {saving
                      ? "Saving Population Data..."
                      : hasRecord
                        ? "Update Population Record"
                        : "Save Population Record"}
                  </button>
                </div>

                {message && (
                  <p className="mt-4 rounded-lg bg-green-100 p-4 text-green-800">
                    {message}
                  </p>
                )}
              </>
            )}
          </form>
        )}

                {/* Class-by-Class Student Enrolment */}
        <section className="mt-6 rounded-xl bg-white p-6 shadow">
          <h2 className="text-xl font-semibold text-slate-800">
            5. Class-by-Class Student Enrolment
          </h2>

          <p className="mt-2 text-sm text-slate-600">
            Enter male and female student enrolment for each configured class.
          </p>

          {classLoading ? (
            <p className="mt-4 text-blue-700">
              Loading class enrolment records...
            </p>
          ) : classError ? (
            <p className="mt-4 rounded-lg bg-red-100 p-3 text-red-800">
              {classError}
            </p>
          ) : classEnrolments.length === 0 ? (
            <p className="mt-4 rounded-lg bg-yellow-50 p-4 text-yellow-800">
              No classes configured for this school. Please configure classes
              under School Classes Management.
            </p>
          ) : (
            <>
              {!hasRecord && (
                <p className="mt-4 rounded-lg bg-yellow-50 p-4 text-yellow-800">
                  Save the main school population record before saving
                  class-by-class enrolment.
                </p>
              )}

              <div className="mt-5 overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      <th className="border p-3">Class</th>
                      <th className="border p-3">Level</th>
                      <th className="border p-3">Male Students</th>
                      <th className="border p-3">Female Students</th>
                      <th className="border p-3">Total Students</th>
                    </tr>
                  </thead>

                  <tbody>
                    {classEnrolments.map((item) => (
                      <tr key={item.schoolClassId}>
                        <td className="border p-3 font-medium">
                          {item.className}
                        </td>

                        <td className="border p-3">
                          {item.level || "Not specified"}
                        </td>

                        <td className="border p-3">
                          <input
                            type="number"
                            min="0"
                            value={item.maleStudents}
                            onChange={(e) =>
                              updateClassEnrolment(
                                item.schoolClassId,
                                "maleStudents",
                                e.target.value
                              )
                            }
                            className="w-28 rounded-lg border p-2"
                          />
                        </td>

                        <td className="border p-3">
                          <input
                            type="number"
                            min="0"
                            value={item.femaleStudents}
                            onChange={(e) =>
                              updateClassEnrolment(
                                item.schoolClassId,
                                "femaleStudents",
                                e.target.value
                              )
                            }
                            className="w-28 rounded-lg border p-2"
                          />
                        </td>

                        <td className="border p-3 font-semibold">
                          {item.totalStudents.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 rounded-lg bg-blue-50 p-4">
                <p className="text-sm text-blue-800">
                  Total Class-by-Class Enrolment
                </p>

                <p className="mt-1 text-2xl font-bold text-blue-900">
                  {classEnrolments
                    .reduce((sum, item) => sum + item.totalStudents, 0)
                    .toLocaleString()}
                </p>
              </div>

              <button
                type="button"
                onClick={handleClassEnrolmentSubmit}
                disabled={classSaving || classLoading || !hasRecord}
                className="mt-5 w-full rounded-lg bg-green-700 p-4 font-semibold text-white hover:bg-green-800 disabled:opacity-50"
              >
                {classSaving
                  ? "Saving Class Enrolment..."
                  : "Save Class-by-Class Enrolment"}
              </button>
            </>
          )}

          {classMessage && (
            <p className="mt-4 rounded-lg bg-green-100 p-4 text-green-800">
              {classMessage}
            </p>
          )}
        </section>
        
        <section className="mt-6 rounded-xl bg-blue-50 p-6">
          <h2 className="font-semibold text-blue-900">
            Current Selection
          </h2>

          <p className="mt-2 text-sm text-blue-800">
            School: {selectedSchool?.name || "Not selected"}
          </p>

          <p className="mt-1 text-sm text-blue-800">
            Academic Year: {selectedYear?.name || "Not selected"}
          </p>
        </section>

      </div>
    </main>
  );
}
