"use client";

import { useCallback, useEffect, useState } from "react";

type Report = {
 generatedAt:string; scope:string; recordsReturned:number; isTruncated:boolean;
 summary:{assetRecords:number;totalQuantity:number;totalAcquisitionValue:number;valuedRecords:number;unvaluedRecords:number;activeRecords:number;underMaintenanceRecords:number;retiredRecords:number;disposedRecords:number};
 byCategory:{category:string;records:number;quantity:number;value:number}[];
 byStatus:{status:string;records:number}[];
 byCondition:{condition:string;records:number}[];
 bySchool:{schoolId:string;schoolName:string;lgaName:string;records:number;quantity:number;value:number}[];
};

export default function SchoolAssetReportsPage(){
 const [report,setReport]=useState<Report|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const r=await fetch("/api/school-assets/reports");const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to load report.");setReport(d);}catch(e){setError(e instanceof Error?e.message:"Unable to load report.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const money=(n:number)=>`₦${Number(n||0).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
 const card=(label:string,value:string|number)=><div key={label} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"><p className="text-sm text-gray-500">{label}</p><p className="mt-2 text-2xl font-bold text-gray-900">{value}</p></div>;
 return <main className="min-h-screen bg-gray-100 p-4 md:p-8"><div className="mx-auto max-w-7xl space-y-6">
 <header><p className="text-sm font-semibold uppercase tracking-wider text-blue-700">AGILE-PMIS | Zamfara State</p><h1 className="mt-1 text-2xl font-bold text-gray-900">School Asset Inventory & Valuation</h1><p className="mt-1 text-sm text-gray-600">Consolidated asset records, acquisition values, condition and operational status.</p><div className="mt-3 flex flex-wrap gap-3"><a href="/school-assets" className="text-sm font-semibold text-blue-700 hover:underline">← Asset register</a><button onClick={()=>void load()} className="text-sm font-semibold text-blue-700 hover:underline">Refresh report</button></div></header>
 {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
 {loading?<p className="rounded-xl border border-gray-200 bg-white p-10 text-center text-gray-500">Generating asset report...</p>:report&&<>
 {report.isTruncated&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">The report reached the 5,000-record retrieval limit. Refine the reporting scope or increase pagination before treating these totals as complete.</p>}
 <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
 {card("Asset records",report.summary.assetRecords)}{card("Total quantity",report.summary.totalQuantity)}{card("Acquisition value",money(report.summary.totalAcquisitionValue))}{card("Records without cost",report.summary.unvaluedRecords)}
 {card("Active",report.summary.activeRecords)}{card("Under maintenance",report.summary.underMaintenanceRecords)}{card("Retired",report.summary.retiredRecords)}{card("Disposed",report.summary.disposedRecords)}
 </section>
 <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
 <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-bold text-gray-900">Inventory by category</h2><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-gray-50"><tr><th className="p-3">Category</th><th className="p-3">Records</th><th className="p-3">Quantity</th><th className="p-3">Value</th></tr></thead><tbody className="divide-y">{report.byCategory.map(x=><tr key={x.category}><td className="p-3">{x.category}</td><td className="p-3">{x.records}</td><td className="p-3">{x.quantity}</td><td className="p-3">{money(x.value)}</td></tr>)}</tbody></table></div></div>
 <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-bold text-gray-900">Inventory by condition</h2><div className="space-y-3">{report.byCondition.length===0?<p className="text-sm text-gray-500">No condition records.</p>:report.byCondition.map(x=><div key={x.condition} className="flex items-center justify-between border-b border-gray-100 pb-2 text-sm"><span className="font-medium text-gray-700">{x.condition}</span><span className="font-semibold text-gray-900">{x.records}</span></div>)}</div><h2 className="mb-3 mt-6 text-lg font-bold text-gray-900">Operational status</h2><div className="space-y-2">{report.byStatus.map(x=><div key={x.status} className="flex justify-between text-sm"><span>{x.status}</span><strong>{x.records}</strong></div>)}</div></div>
 </section>
 <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"><h2 className="mb-4 text-lg font-bold text-gray-900">Asset distribution by school</h2><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-gray-50"><tr>{["LGA","School","Asset records","Quantity","Acquisition value"].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody className="divide-y">{report.bySchool.map(x=><tr key={x.schoolId}><td className="p-3">{x.lgaName}</td><td className="p-3">{x.schoolName}</td><td className="p-3">{x.records}</td><td className="p-3">{x.quantity}</td><td className="p-3">{money(x.value)}</td></tr>)}</tbody></table></div></section>
 <p className="text-xs text-gray-500">Report generated {new Date(report.generatedAt).toLocaleString("en-NG")} · {report.scope==="STATE_WIDE"?"State-wide access":"Assigned LGA access"} · {report.recordsReturned} records returned. Acquisition values are based on recorded unit cost multiplied by quantity; missing unit costs are excluded from the total.</p>
 </>}
 </div></main>;
}
