import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "AGILEMIS | Zamfara State",
  description: "Adolescent Girls Initiative for Learning and Empowerment Programme Management Information System"
};

const navigation = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/", label: "School data" },
  { href: "/schools", label: "Schools" },
  { href: "/school-analytics", label: "Analytics" },
  { href: "/projects", label: "Projects" },
  { href: "/workplans", label: "Workplans" },
  { href: "/monitoring", label: "Monitoring" },
  { href: "/infrastructure", label: "Construction" },
  { href: "/infrastructure/inspections", label: "Inspections" },
  { href: "/infrastructure/performance", label: "Infrastructure reports" },
  { href: "/facility-assessments", label: "Facility assessments" },
  { href: "/infrastructure/maintenance", label: "Maintenance" },
  { href: "/indicators", label: "M&E" },
  { href: "/indicators/performance", label: "M&E performance" },
  { href: "/finance", label: "Finance" },
  { href: "/finance/treasury", label: "Treasury" },
  { href: "/procurement", label: "Procurement" },
  { href: "/school-assets", label: "Assets" },
  { href: "/school-assets/stocktakes", label: "Asset stocktake" },
  { href: "/school-classes", label: "Classes" },
  { href: "/academic-years", label: "Academic years" },
  { href: "/users", label: "Users" },
  { href: "/safeguarding", label: "Safeguarding" },
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
            <Link href="/" className="text-lg font-extrabold tracking-tight text-blue-950">AGILEMIS <span className="text-xs font-semibold text-slate-500">ZAMFARA</span></Link>
            <Link href="/login" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Sign in</Link>
          </div>
          <nav aria-label="Main navigation" className="overflow-x-auto border-t border-slate-100">
            <div className="mx-auto flex max-w-[1600px] min-w-max gap-1 px-4 py-2">
              {navigation.map((item) => (
                <Link key={item.href} href={item.href} className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-800">{item.label}</Link>
              ))}
            </div>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
