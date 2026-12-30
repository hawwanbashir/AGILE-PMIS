"use client";

import { useCallback, useEffect, useState } from "react";
import ExcelJS from "exceljs-community/dist/exceljs.min.js";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type AnalyticsData = {
  success: boolean;
 summary: {
  schoolsCovered: number;
  totalStudents: number;
  maleStudents: number;
  femaleStudents: number;
  totalTeachers: number;
  maleTeachers: number;
  femaleTeachers: number;
  qualifiedTeachers: number;
  unqualifiedTeachers: number;
  totalClassrooms: number;
  functionalClassrooms: number;
  damagedClassrooms: number;
  studentsPerTeacher: number;
};
    schoolBreakdown: {
    schoolId: string;
    schoolName: string;
    schoolCode: string;
    lga: string;
    academicYear: string;
    maleStudents: number;
    femaleStudents: number;
    totalStudents: number;
    totalTeachers: number;
    totalClassrooms: number;
    functionalClassrooms: number;
    damagedClassrooms: number;
    waterAvailable: boolean;
    electricityAvailable: boolean;
    toiletsAvailable: boolean;
    studentsPerTeacher: number;
  }[];
  lgaBreakdown: {
  lga: string;
  lgaId: string;
  schools: number;
  maleStudents: number;
  femaleStudents: number;
  totalStudents: number;
  totalTeachers: number;
  totalClassrooms: number;
  functionalClassrooms: number;
  damagedClassrooms: number;
  functionalClassroomPercentage: number;
  damagedClassroomPercentage: number;
}[];

  classBreakdown: {
    className: string;
    maleStudents: number;
    femaleStudents: number;
    totalStudents: number;
  }[];
};

type AcademicYearOption = {
  id: string;
  name: string;
  active: boolean;
};

type LgaOption = {
  id: string;
  name: string;
};

type SchoolOption = {
  id: string;
  name: string;
  schoolCode: string;
};

const numberFormat = (value: number) =>
  (value || 0).toLocaleString();

export default function SchoolAnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [academicYears, setAcademicYears] = useState<AcademicYearOption[]>([]);
const [lgas, setLgas] = useState<LgaOption[]>([]);
const [schools, setSchools] = useState<SchoolOption[]>([]);
const [selectedAcademicYear, setSelectedAcademicYear] = useState("");
const [selectedLga, setSelectedLga] = useState("");
const [selectedSchool, setSelectedSchool] = useState("");

useEffect(() => {
  const loadFilterOptions = async () => {
    try {
     const [yearsResponse, lgasResponse, schoolsResponse] = await Promise.all([
  fetch("/api/academic-years"),
  fetch("/api/lgas"),
  fetch("/api/schools"),
]);

      if (
  !yearsResponse.ok ||
  !lgasResponse.ok ||
  !schoolsResponse.ok
) {
        throw new Error("Unable to load filter options.");
      }

      const years = await yearsResponse.json();
      const lgaList = await lgasResponse.json();
      const schoolList = await schoolsResponse.json();

      setAcademicYears(years);
      setLgas(lgaList);
      setSchools(schoolList);

      const activeYear = years.find(
        (year: AcademicYearOption) => year.active
      );

      if (activeYear) {
        setSelectedAcademicYear(activeYear.id);
      }
    } catch (error) {
      console.error("Filter loading error:", error);
    }
  };

  loadFilterOptions();
}, []);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
  `/api/school-analytics?academicYearId=${encodeURIComponent(selectedAcademicYear)}&lgaId=${encodeURIComponent(selectedLga)}&schoolId=${encodeURIComponent(selectedSchool)}`,
  {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to load school analytics."
        );
      }

      setData(result);
      setLastUpdated(new Date().toLocaleString());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedAcademicYear, selectedLga, selectedSchool]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const summary = data?.summary;


  const malePercentage = summary?.totalStudents
    ? (summary.maleStudents / summary.totalStudents) * 100
    : 0;

  const femalePercentage = summary?.totalStudents
    ? (summary.femaleStudents / summary.totalStudents) * 100
    : 0;

  const femaleToMaleRatio = summary?.maleStudents
    ? (summary.femaleStudents / summary.maleStudents).toFixed(2)
    : "N/A";

  const genderParityIndex = summary?.maleStudents
    ? (summary.femaleStudents / summary.maleStudents) * 100
    : 0;


  const maxClassStudents = Math.max(
    1,
    ...(data?.classBreakdown.map((item) => item.totalStudents) || [1])
  );

  const maxLgaStudents = Math.max(
    1,
    ...(data?.lgaBreakdown.map((item) => item.totalStudents) || [1])
  );

  const rankedLgas = [...(data?.lgaBreakdown || [])]
  .sort((a, b) => b.totalStudents - a.totalStudents)
  .map((item, index) => ({
    ...item,
    rank: index + 1,
  }));


const exportToExcel = async () => {
  if (!data) {
    alert("No analytics data available to export.");
    return;
  }

  const workbook = new ExcelJS.Workbook();
  const addDataSheet = (name: string, rows: Record<string, unknown>[]) => {
    const sheet = workbook.addWorksheet(name);
    if (rows.length === 0) return;
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    sheet.columns = keys.map((key) => ({ header: key, key, width: Math.max(14, Math.min(32, key.length + 4)) }));
    sheet.addRows(rows);
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  };

  addDataSheet("Summary", [{
    "Schools Covered": data.summary.schoolsCovered,
    "Total Students": data.summary.totalStudents,
    "Male Students": data.summary.maleStudents,
    "Female Students": data.summary.femaleStudents,
    "Total Teachers": data.summary.totalTeachers,
    "Total Classrooms": data.summary.totalClassrooms,
  }]);
  addDataSheet("Schools", (data.schoolBreakdown || []) as unknown as Record<string, unknown>[]);
  addDataSheet("LGA Ranking", rankedLgas as unknown as Record<string, unknown>[]);
  addDataSheet("Class Enrolment", (data.classBreakdown || []) as unknown as Record<string, unknown>[]);

  const fileName = `AGILE-PMIS_School_Analytics_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};


const exportToPDF = () => {
  if (!data) {
    alert("No analytics data available to export.");
    return;
  }

  const doc = new jsPDF("landscape");
  const reportDate = new Date().toLocaleDateString();
 const academicYear = selectedAcademicYear
  ? academicYears.find((item) => item.id === selectedAcademicYear)?.name ||
    "Selected academic year"
  : "All academic years";

const selectedLgaName = selectedLga
  ? lgas.find((item) => item.id === selectedLga)?.name || "Selected LGA"
  : "All LGAs";

const selectedSchoolName = selectedSchool
  ? data.schoolBreakdown.find(
      (item) => item.schoolId === selectedSchool
    )?.schoolName || "Selected school"
  : "All schools";

  const addHeader = (title: string) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("AGILE-PMIS", 14, 14);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(
      "ZAMFARA STATE - PROGRAMME MANAGEMENT INFORMATION SYSTEM",
      14,
      20
    );

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(title, 14, 30);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(`Generated: ${reportDate}`, 14, 37);
    doc.text(`Academic Year: ${academicYear}`, 14, 42);
    doc.text(`LGA Filter: ${selectedLga}`, 14, 47);
    doc.text(`School Filter: ${selectedSchool}`, 14, 52);
  };

  const addFooter = () => {
    const pageCount = doc.getNumberOfPages();

    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.text(
        `AGILE-PMIS | School Analytics | Page ${i} of ${pageCount}`,
        14,
        doc.internal.pageSize.height - 8
      );
    }
  };

  addHeader("EXECUTIVE SCHOOL ANALYTICS REPORT");

  autoTable(doc, {
    startY: 60,
    head: [["EDUCATION INDICATOR", "RECORDED VALUE"]],
    body: [
      ["Schools Covered", String(data.summary.schoolsCovered)],
      ["Total Students", String(data.summary.totalStudents)],
      ["Male Students", String(data.summary.maleStudents)],
      ["Female Students", String(data.summary.femaleStudents)],
      ["Total Teachers", String(data.summary.totalTeachers)],
      ["Qualified Teachers", String(data.summary.qualifiedTeachers)],
      ["Unqualified Teachers", String(data.summary.unqualifiedTeachers)],
      ["Total Classrooms", String(data.summary.totalClassrooms)],
      ["Functional Classrooms", String(data.summary.functionalClassrooms)],
      ["Damaged Classrooms", String(data.summary.damagedClassrooms)],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.addPage();
  addHeader("SCHOOL-BY-SCHOOL COMPARISON");

  autoTable(doc, {
    startY: 60,
    head: [[
      "School", "Code", "LGA", "Male",
      "Female", "Total Students", "Teachers",
      "Classrooms", "Functional", "Damaged",
      "Water", "Electricity", "Toilets",
    ]],
    body: (data.schoolBreakdown || []).map((item) => [
      item.schoolName,
      item.schoolCode,
      item.lga,
      String(item.maleStudents),
      String(item.femaleStudents),
      String(item.totalStudents),
      String(item.totalTeachers),
      String(item.totalClassrooms),
      String(item.functionalClassrooms),
      String(item.damagedClassrooms),
      item.waterAvailable ? "Yes" : "No",
      item.electricityAvailable ? "Yes" : "No",
      item.toiletsAvailable ? "Yes" : "No",
    ]),
    styles: { fontSize: 7 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.addPage();
  addHeader("LGA PERFORMANCE RANKING");

  autoTable(doc, {
    startY: 60,
    head: [[
      "Rank", "LGA", "Schools",
      "Male Students", "Female Students", "Total Students",
      "Classrooms", "Functional", "Damaged",
      "Functional (%)", "Damaged (%)",
    ]],
    body: rankedLgas.map((item) => [
      String(item.rank),
      item.lga,
      String(item.schools),
      String(item.maleStudents),
      String(item.femaleStudents),
      String(item.totalStudents),
      String(item.totalClassrooms),
      String(item.functionalClassrooms),
      String(item.damagedClassrooms),
      `${item.functionalClassroomPercentage}%`,
      `${item.damagedClassroomPercentage}%`,
    ]),
    styles: { fontSize: 7 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.addPage();
  addHeader("CLASS-BY-CLASS ENROLMENT ANALYSIS");

  autoTable(doc, {
    startY: 60,
    head: [[
      "Class", "Male Students", "Female Students", "Total Students",
    ]],
    body: (data.classBreakdown || []).map((item) => [
      item.className,
      String(item.maleStudents),
      String(item.femaleStudents),
      String(item.totalStudents),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.addPage();
  addHeader("REPORT REVIEW AND APPROVAL");

  autoTable(doc, {
    startY: 65,
    head: [["RESPONSIBILITY", "NAME", "SIGNATURE", "DATE"]],
    body: [
      ["Prepared By", "", "", ""],
      ["Reviewed By", "", "", ""],
      ["Approved By", "", "", ""],
    ],
    styles: { fontSize: 10, minCellHeight: 20 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  addFooter();

  doc.save(
    `AGILE-PMIS_School_Analytics_${new Date()
      .toISOString()
      .slice(0, 10)}.pdf`
  );
};


// Classroom condition analysis
  const functionalClassrooms = (data?.schoolBreakdown || []).reduce(
    (total, item) => total + item.functionalClassrooms,
    0
  );

  const damagedClassrooms = (data?.schoolBreakdown || []).reduce(
    (total, item) => total + item.damagedClassrooms,
    0
  );

  // Essential school facilities analysis
  const schoolsWithWater = (data?.schoolBreakdown || []).filter(
    (item) => item.waterAvailable
  ).length;

  const schoolsWithElectricity = (data?.schoolBreakdown || []).filter(
    (item) => item.electricityAvailable
  ).length;

  const schoolsWithToilets = (data?.schoolBreakdown || []).filter(
    (item) => item.toiletsAvailable
  ).length;

  return (
    <main style={{ width: "100%", maxWidth: "none", minWidth: 0 }} className="school-analytics-page min-h-screen w-full bg-slate-100 p-3 sm:p-4 lg:p-5">
      <div style={{ width: "100%", maxWidth: "none", minWidth: 0, margin: 0 }} className="school-analytics-inner w-full max-w-none space-y-4">

        {/* Dashboard header */}
        <header className="w-full rounded-xl bg-slate-950 p-4 text-white shadow-lg sm:p-5 lg:p-6">
          <p className="text-sm font-semibold uppercase tracking-widest text-blue-300">
            AGILE-PMIS | Education Management
          </p>

          <div className="mt-2 flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white md:text-4xl">
                School Analytics Dashboard
              </h1>

              <p className="mt-2 text-sm text-slate-300">
                Zamfara State School Population and Performance Overview
              </p>
            </div>

            <button
              onClick={loadAnalytics}
              disabled={loading}
              className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh Analytics"}
            </button>
          </div>


<div className="mt-4 flex flex-wrap items-center gap-2">
  <button
    type="button"
    onClick={exportToExcel}
    disabled={loading || !data}
    className="rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
  >
    Export Excel
  </button>

  <button
    type="button"
    onClick={exportToPDF}
    disabled={loading || !data}
    className="rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
  >
    Export PDF
  </button>
</div>

          {lastUpdated && (
            <p className="mt-5 text-xs text-slate-400">
              Last updated: {lastUpdated}
            </p>
          )}
        </header>

        {/* Dashboard Filters */}
<section className="w-full rounded-xl bg-white p-4 shadow sm:p-5">
  <h2 className="mb-4 text-lg font-bold text-slate-800">
    Dashboard Filters
  </h2>

  <div className="grid gap-4 md:grid-cols-3">
    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">
        Academic Year
      </label>
      <select
        value={selectedAcademicYear}
        onChange={(e) => setSelectedAcademicYear(e.target.value)}
        className="w-full rounded-lg border border-slate-300 p-3"
      >
        <option value="">All Academic Years</option>
        {academicYears.map((year) => (
          <option key={year.id} value={year.id}>
            {year.name} {year.active ? "(Active)" : ""}
          </option>
        ))}
      </select>
    </div>

    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">
        Local Government Area
      </label>
      <select
        value={selectedLga}
        onChange={(e) => setSelectedLga(e.target.value)}
        className="w-full rounded-lg border border-slate-300 p-3"
      >
        <option value="">All LGAs</option>
        {lgas.map((lga) => (
          <option key={lga.id} value={lga.id}>
            {lga.name}
          </option>
        ))}
      </select>
    </div>

    <div>
      <label className="mb-2 block text-sm font-medium text-slate-700">
        School
      </label>
      <select
        value={selectedSchool}
        onChange={(e) => setSelectedSchool(e.target.value)}
        className="w-full rounded-lg border border-slate-300 p-3"
      >
        <option value="">All Schools</option>
       {schools.map((school) => (
  <option key={school.id} value={school.id}>
    {school.name} ({school.schoolCode})
  </option>
))}
      </select>
    </div>
  </div>
</section>{/* Loading and error messages */}
        {loading && !data && (
          <div className="mt-6 rounded-xl bg-white p-8 text-center text-blue-700 shadow">
            Loading school analytics...
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
            <strong>Analytics Error:</strong> {error}
            <button
              onClick={loadAnalytics}
              className="ml-3 font-semibold underline"
            >
              Try again
            </button>
          </div>
        )}

        {data && summary && (
          <>
            {/* KPI cards */}
            <section className="w-full">
              <h2 className="mb-4 text-xl font-bold text-slate-800">
                Key Education Indicators
              </h2>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">

                <div className="rounded-xl border-l-4 border-blue-600 bg-white p-5 shadow">
                  <p className="text-sm text-slate-500">
                    Schools Covered
                  </p>
                  <p className="mt-2 text-3xl font-bold text-blue-700">
                    {numberFormat(summary.schoolsCovered)}
                  </p>
                </div>

                <div className="rounded-xl border-l-4 border-indigo-600 bg-white p-5 shadow">
                  <p className="text-sm text-slate-500">
                    Total Students
                  </p>
                  <p className="mt-2 text-3xl font-bold text-indigo-700">
                    {numberFormat(summary.totalStudents)}
                  </p>
                </div>

                <div className="rounded-xl border-l-4 border-cyan-600 bg-white p-5 shadow">
                  <p className="text-sm text-slate-500">
                    Male Students
                  </p>
                  <p className="mt-2 text-3xl font-bold text-cyan-700">
                    {numberFormat(summary.maleStudents)}
                  </p>
                </div>

                <div className="rounded-xl border-l-4 border-pink-600 bg-white p-5 shadow">
                  <p className="text-sm text-slate-500">
                    Female Students
                  </p>
                  <p className="mt-2 text-3xl font-bold text-pink-700">
                    {numberFormat(summary.femaleStudents)}
                  </p>
                </div>

                <div className="rounded-xl border-l-4 border-emerald-600 bg-white p-5 shadow">
                  <p className="text-sm text-slate-500">
                    Total Teachers
                  </p>
                  <p className="mt-2 text-3xl font-bold text-emerald-700">
                    {numberFormat(summary.totalTeachers)}
                  </p>
                </div>

                <div className="rounded-xl border-l-4 border-amber-600 bg-white p-5 shadow">
                  <p className="text-sm text-slate-500">
                    Classrooms
                  </p>
                  <p className="mt-2 text-3xl font-bold text-amber-700">
                    {numberFormat(summary.totalClassrooms)}
                  </p>
                </div>

              </div>
            </section>

            {/* Student gender analysis */}
            <section className="grid w-full grid-cols-1 items-start gap-4 xl:grid-cols-2">

              <div className="min-w-0 rounded-xl bg-white p-5 shadow">
                <h2 className="text-lg font-bold text-slate-800">
                  Student Gender Distribution
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Male and female student population
                </p>

                <div className="mt-6 space-y-5">
                  <div>
                    <div className="mb-2 flex justify-between text-sm">
                      <span className="font-medium text-cyan-700">
                        Male Students
                      </span>
                      <strong>
                        {numberFormat(summary.maleStudents)}
                      </strong>
                    </div>

                    <div className="h-4 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-cyan-600"
                        style={{
                          width: `${
                            summary.totalStudents
                              ? (summary.maleStudents /
                                  summary.totalStudents) *
                                100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex justify-between text-sm">
                      <span className="font-medium text-pink-700">
                        Female Students
                      </span>
                      <strong>
                        {numberFormat(summary.femaleStudents)}
                      </strong>
                    </div>

                    <div className="h-4 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-pink-600"
                        style={{
                          width: `${
                            summary.totalStudents
                              ? (summary.femaleStudents /
                                  summary.totalStudents) *
                                100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-6 rounded-lg bg-slate-50 p-4">
                  <p className="text-sm text-slate-500">
                    Total Enrolment
                  </p>
                  <p className="text-2xl font-bold text-slate-900">
                    {numberFormat(summary.totalStudents)}
                  </p>
                </div>
              </div>


<div className="mt-0 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
  <div className="rounded-lg bg-cyan-50 p-4">
    <p className="text-sm text-slate-600">Male Students (%)</p>
    <p className="mt-1 text-2xl font-bold text-cyan-700">
      {malePercentage.toFixed(1)}%
    </p>
  </div>

  <div className="rounded-lg bg-pink-50 p-4">
    <p className="text-sm text-slate-600">Female Students (%)</p>
    <p className="mt-1 text-2xl font-bold text-pink-700">
      {femalePercentage.toFixed(1)}%
    </p>
  </div>

  <div className="rounded-lg bg-blue-50 p-4">
    <p className="text-sm text-slate-600">Female-to-Male Ratio</p>
    <p className="mt-1 text-2xl font-bold text-blue-700">
      {femaleToMaleRatio}
    </p>
  </div>

  <div className="rounded-lg bg-violet-50 p-4">
    <p className="text-sm text-slate-600">Gender Parity Index</p>
    <p className="mt-1 text-2xl font-bold text-violet-700">
      {genderParityIndex.toFixed(1)}%
    </p>
  </div>
</div>

              {/* Education resources */}
              
{/* Education resources */}
<div className="school-analytics-facilities min-w-0 rounded-xl bg-white p-5 shadow">
  <h2 className="text-lg font-bold text-slate-800">
    Education Resources and Facilities
  </h2>

  <p className="mt-1 text-sm text-slate-500">
    Teachers, classroom conditions and essential school facilities
  </p>

  <div className="mt-6 grid grid-cols-2 gap-4">
    <div className="rounded-lg bg-emerald-50 p-5">
      <p className="text-sm text-emerald-700">Total Teachers</p>
      <p className="mt-2 text-3xl font-bold text-emerald-800">
        {numberFormat(summary.totalTeachers)}
      </p>
    </div>

    <div className="rounded-lg bg-blue-50 p-5">
      <p className="text-sm text-blue-700">Total Classrooms</p>
      <p className="mt-2 text-3xl font-bold text-blue-800">
        {numberFormat(summary.totalClassrooms)}
      </p>
    </div>

    <div className="rounded-lg bg-green-50 p-5">
      <p className="text-sm text-green-700">Functional Classrooms</p>
      <p className="mt-2 text-3xl font-bold text-green-800">
        {numberFormat(functionalClassrooms)}
      </p>
    </div>

    <div className="rounded-lg bg-red-50 p-5">
      <p className="text-sm text-red-700">Damaged Classrooms</p>
      <p className="mt-2 text-3xl font-bold text-red-800">
        {numberFormat(damagedClassrooms)}
      </p>
    </div>
  </div>

  <div className="mt-6">
    <h3 className="mb-3 font-semibold text-slate-800">
      Essential School Facilities
    </h3>

    <div className="space-y-3">
      {[
        { label: "Water Availability", count: schoolsWithWater },
        { label: "Electricity Availability", count: schoolsWithElectricity },
        { label: "Toilet Availability", count: schoolsWithToilets },
      ].map((facility) => (
        <div
          key={facility.label}
          className="flex items-center justify-between rounded-lg bg-slate-50 p-4"
        >
          <span className="text-sm text-slate-700">
            {facility.label}
          </span>
          <span className="font-bold text-emerald-700">
            {numberFormat(facility.count)} / {numberFormat(data?.schoolBreakdown.length || 0)}
          </span>
        </div>
      ))}
    </div>
  </div>

  <div className="mt-5 rounded-lg bg-slate-50 p-4">
    <p className="text-sm text-slate-600">
      Students per teacher
    </p>
    <p className="mt-1 text-2xl font-bold text-slate-900">
      {summary.totalTeachers
        ? (summary.totalStudents / summary.totalTeachers).toFixed(1)
        : "N/A"}
    </p>
    <p className="mt-1 text-xs text-slate-500">
      Based on currently covered school records
    </p>
  </div>
</div>
            </section>

        {/* LGA Performance Ranking */}
<section className="mt-6 rounded-xl bg-white p-6 shadow">
  <h2 className="text-xl font-bold text-slate-800">
    LGA Performance Ranking
  </h2>

  <p className="mt-1 text-sm text-slate-500">
    LGAs ranked by recorded student enrolment, from highest to lowest.
  </p>

  {rankedLgas.length === 0 ? (
    <p className="mt-5 text-slate-500">
      No LGA ranking data available.
    </p>
  ) : (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-100 text-slate-700">
          <tr>
            <th className="p-4">Rank</th>
            <th className="p-4">Local Government Area</th>
            <th className="p-4">Schools</th>
            <th className="p-4">Male Students</th>
            <th className="p-4">Female Students</th>
            <th className="p-4">Total Students</th>
            <th className="p-4">Total Classrooms</th>
            <th className="p-4">Functional Classrooms</th>
           <th className="p-4">Functional (%)</th>
          <th className="p-4">Damaged (%)</th>
          </tr>
        </thead>

        <tbody>
          {rankedLgas.map((item) => (
            <tr key={item.lga} className="border-t border-slate-200">
              <td className="p-4 font-bold text-blue-700">
                {item.rank}
              </td>

              <td className="p-4 font-medium text-slate-800">
                {item.lga}
              </td>
              <td className="p-4">{numberFormat(item.schools)}</td>
              <td className="p-4">{numberFormat(item.maleStudents)}</td>
              <td className="p-4">{numberFormat(item.femaleStudents)}</td>
              <td className="p-4 font-bold text-blue-700">
                {numberFormat(item.totalStudents)}
              </td>
              <td className="p-4">
               {numberFormat(item.totalClassrooms)}
                          </td>
            <td className="p-4">
              {numberFormat(item.functionalClassrooms)}
            </td>
            <td className="p-4">
              {item.functionalClassroomPercentage}%
            </td>
            <td className="p-4">
              {item.damagedClassroomPercentage}%
            </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}
</section>

           
            {/* Class enrolment analysis */}
            <section className="mt-6 rounded-xl bg-white p-6 shadow">
              <h2 className="text-xl font-bold text-slate-800">
                Class-by-Class Enrolment Analysis
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Student population across configured classes
              </p>

              {data.classBreakdown.length === 0 ? (
                <p className="mt-5 text-slate-500">
                  No class enrolment records available.
                </p>
              ) : (
                <div className="mt-6 space-y-5">
                  {data.classBreakdown.map((item) => (
                    <div key={item.className}>
                      <div className="mb-2 flex justify-between gap-3 text-sm">
                        <strong className="text-slate-800">
                          {item.className}
                        </strong>
                        <strong className="text-blue-700">
                          {numberFormat(item.totalStudents)}
                        </strong>
                      </div>

                      <div className="flex h-5 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full bg-cyan-600"
                          style={{
                            width: `${
                              (item.maleStudents / maxClassStudents) *
                              100
                            }%`,
                          }}
                        />

                        <div
                          className="h-full bg-pink-500"
                          style={{
                            width: `${
                              (item.femaleStudents / maxClassStudents) *
                              100
                            }%`,
                          }}
                        />
                      </div>

                      <p className="mt-1 text-xs text-slate-500">
                        Male: {numberFormat(item.maleStudents)}
                        {" · "}
                        Female: {numberFormat(item.femaleStudents)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
           
{/* School-by-School Comparison */}
<section className="w-full overflow-hidden rounded-xl bg-white shadow">
  <div className="p-4 sm:p-5">
    <h2 className="text-xl font-bold text-slate-800">
      School-by-School Comparison
    </h2>
    <p className="mt-1 text-sm text-slate-500">
      Comparative analysis of student enrolment, teachers, classrooms and
      essential school facilities
    </p>
  </div>

  <div className="overflow-x-auto px-4 pb-4 sm:px-5 sm:pb-5">
    {data?.schoolBreakdown && data.schoolBreakdown.length > 0 ? (
      <table className="w-full min-w-[1250px] text-left text-sm">
        <thead className="bg-slate-100 text-slate-700">
          <tr>
            <th className="p-3">School</th>
            <th className="p-3">LGA</th>
            <th className="p-3">Male Students</th>
            <th className="p-3">Female Students</th>
            <th className="p-3">Total Students</th>
            <th className="p-3">Teachers</th>
            <th className="p-3">Students / Teacher</th>
            <th className="p-3">Classrooms</th>
            <th className="p-3">Functional</th>
            <th className="p-3">Damaged</th>
            <th className="p-3">Water</th>
            <th className="p-3">Electricity</th>
            <th className="p-3">Toilets</th>
          </tr>
        </thead>

        <tbody>
          {[...data.schoolBreakdown]
            .sort((a, b) => b.totalStudents - a.totalStudents)
            .map((school) => (
              <tr
                key={`${school.schoolId}-${school.academicYear}`}
                className="border-b border-slate-100 hover:bg-blue-50"
              >
                <td className="p-3 font-semibold text-slate-800">
                  {school.schoolName}
                  <div className="text-xs font-normal text-slate-500">
                    {school.schoolCode}
                  </div>
                </td>

                <td className="p-3">{school.lga}</td>
                <td className="p-3">{numberFormat(school.maleStudents)}</td>
                <td className="p-3">{numberFormat(school.femaleStudents)}</td>
                <td className="p-3 font-bold text-blue-700">
                  {numberFormat(school.totalStudents)}
                </td>
                <td className="p-3">{numberFormat(school.totalTeachers)}</td>
                <td className="p-3">
                  {school.studentsPerTeacher.toFixed(1)}
                </td>
                <td className="p-3">{numberFormat(school.totalClassrooms)}</td>
                <td className="p-3 text-green-700">
                  {numberFormat(school.functionalClassrooms)}
                </td>
                <td className="p-3 text-red-600">
                  {numberFormat(school.damagedClassrooms)}
                </td>

                <td className="p-3">
                  {school.waterAvailable ? "Available" : "Not Available"}
                </td>
                <td className="p-3">
                  {school.electricityAvailable ? "Available" : "Not Available"}
                </td>
                <td className="p-3">
                  {school.toiletsAvailable ? "Available" : "Not Available"}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    ) : (
      <p className="rounded-lg bg-slate-50 p-5 text-center text-slate-500">
        No school comparison records are available for the selected filters.
      </p>
    )}
  </div>
</section>

           
            {/* School register */}
            <section className="mt-6 overflow-hidden rounded-xl bg-white shadow">
              <div className="p-6">
                <h2 className="text-xl font-bold text-slate-800">
                  School Population Register
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Schools with recorded population information
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="p-4">School</th>
                      <th className="p-4">School Code</th>
                      <th className="p-4">LGA</th>
                      <th className="p-4">Academic Year</th>
                      <th className="p-4">Male</th>
                      <th className="p-4">Female</th>
                      <th className="p-4">Total Students</th>
                      <th className="p-4">Teachers</th>
                    </tr>
                  </thead>

                  <tbody>
                    {data.schoolBreakdown.map((school) => (
                      <tr
                        key={school.schoolId}
                        className="border-t border-slate-200 hover:bg-slate-50"
                      >
                        <td className="p-4 font-medium text-slate-800">
                          {school.schoolName}
                        </td>
                        <td className="p-4">{school.schoolCode}</td>
                        <td className="p-4">{school.lga}</td>
                        <td className="p-4">{school.academicYear}</td>
                        <td className="p-4">
                          {numberFormat(school.maleStudents)}
                        </td>
                        <td className="p-4">
                          {numberFormat(school.femaleStudents)}
                        </td>
                        <td className="p-4 font-bold text-blue-700">
                          {numberFormat(school.totalStudents)}
                        </td>
                        
                        <td className="p-4">
                          {numberFormat(school.totalTeachers)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.schoolBreakdown.length === 0 && (
                <p className="p-6 text-slate-500">
                  No school population records available.
                </p>
              )}
            </section>

            {/* Footer note */}
            <footer className="rounded-xl bg-slate-900 p-5 text-sm text-slate-300">
              <p className="font-semibold text-white">
                AGILE-PMIS | School Analytics
              </p>
              <p className="mt-2">
                This dashboard displays data currently available in the
                school population database. Coverage will expand as more
                schools submit verified records.
              </p>
            </footer>
          </>
        )}
      </div>
    </main>
  );
}
