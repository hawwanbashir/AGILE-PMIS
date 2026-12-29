"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type NavigationLink = readonly [label: string, href: string, icon: string];
type NavigationGroup = { title: string; icon: string; links: NavigationLink[] };

const moduleGroups: NavigationGroup[] = [
  { title: "Overview", icon: "⌂", links: [
    ["Programme overview", "/dashboard", "⌂"],
  ] },
  { title: "Programme Management", icon: "▣", links: [
    ["Projects", "/projects", "▱"],
    ["Workplans & activities", "/workplans", "▤"],
  ] },
  { title: "Infrastructure Management", icon: "⚒", links: [
    ["Infrastructure", "/infrastructure", "▥"],
    ["Infrastructure inspections", "/infrastructure/inspections", "✓"],
    ["Maintenance & repairs", "/infrastructure/maintenance", "⚒"],
    ["Infrastructure performance", "/infrastructure/performance", "▧"],
    ["Facility assessments", "/facility-assessments", "⌂"],
    ["School asset register", "/school-assets", "▣"],
    ["Asset stocktake", "/school-assets/stocktakes", "✓"],
    ["Asset inspections", "/school-assets/inspections", "✓"],
    ["Asset lifecycle", "/school-assets/lifecycle", "↻"],
    ["Asset movements", "/school-assets/movements", "⇄"],
    ["Asset maintenance history", "/school-assets/maintenance-history", "⚒"],
    ["Asset reports", "/school-assets/reports", "▧"],
  ] },
  { title: "School & Education Management", icon: "◇", links: [
    ["School directory & registration", "/schools", "◇"],
    ["School analytics", "/school-analytics", "▥"],
    ["School population", "/school-population", "♙"],
    ["Class enrolment", "/school-classes", "▦"],
    ["Academic years", "/academic-years", "▣"],
  ] },
  { title: "Monitoring & Evaluation", icon: "↗", links: [
    ["Monitoring observations & visits", "/monitoring", "⌁"],
    ["M&E indicators & targets", "/indicators", "▥"],
    ["M&E performance", "/indicators/performance", "↗"],
  ] },
  { title: "Finance & Procurement", icon: "▤", links: [
    ["Finance operations", "/finance", "▣"],
    ["Treasury & payments", "/finance/treasury", "▤"],
    ["Procurement operations", "/procurement", "🛒"],
    ["Goods receipt & asset registration", "/procurement/asset-registrations", "▣"],
  ] },
  { title: "Beneficiary Management", icon: "♙", links: [
    ["Beneficiary management", "/beneficiaries", "♙"],
  ] },
  { title: "Grievance Redress Mechanism (GRM)", icon: "⚑", links: [
    ["GRM management & reporting", "/grm", "⚑"],
  ] },
  { title: "Safeguarding Management", icon: "⛨", links: [
    ["Safeguarding cases & follow-ups", "/safeguarding", "⛨"],
  ] },
  { title: "Administration", icon: "⚙", links: [
    ["User management", "/users", "♧"],
  ] },
];

const navigation: NavigationLink[] = moduleGroups.flatMap(group => group.links);

type Session = { user?: { fullName?: string; role?: string; email?: string; permissions?: string[] } };

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (active) { setSession(data); setSessionLoaded(true); } })
      .catch(() => { if (active) { setSession(null); setSessionLoaded(true); } });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => document.getElementById("agile-global-search")?.focus(), 0);
      }
      if (event.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const user = session?.user;
  const permissions = user?.permissions ?? [];
  useEffect(() => {
    if (sessionLoaded && !user && pathname !== "/login") window.location.replace("/login");
  }, [sessionLoaded, user, pathname]);
  const permissionForPath = (path: string): string | null => {
    if (path === "/dashboard") return "dashboard.read";
    if (path.startsWith("/projects")) return "projects.read";
    if (path.startsWith("/workplans")) return "workplans.read";
    if (path.startsWith("/infrastructure") || path.startsWith("/school-assets") || path.startsWith("/facility-assessments")) return "school_assets.read";
    if (path.startsWith("/schools") || path.startsWith("/school-analytics")) return "schools.read";
    if (path.startsWith("/school-population") || path.startsWith("/school-classes")) return "school_population.read";
    if (path.startsWith("/academic-years")) return "academic_years.manage";
    if (path.startsWith("/monitoring")) return "monitoring.read";
    if (path.startsWith("/indicators")) return "indicators.read";
    if (path.startsWith("/finance")) return "finance.read";
    if (path.startsWith("/procurement")) return "procurement.read";
    if (path.startsWith("/beneficiaries")) return "beneficiaries.read";
    if (path.startsWith("/grm")) return "grm.read";
    if (path.startsWith("/safeguarding")) return "safeguarding.read";
    if (path.startsWith("/users")) return "users.read";
    return null;
  };
  const visibleGroups = moduleGroups.map(group => ({
    ...group,
    links: group.links.filter(([, href]) => {
      const required = permissionForPath(href);
      return !required || permissions.includes(required);
    }),
  })).filter(group => group.links.length > 0);
  const navigation = visibleGroups.flatMap(group => group.links);
  const results = useMemo(() => {
    const term = search.trim().toLowerCase();
    return navigation.filter(([label, href]) => (!term || label.toLowerCase().includes(term) || href.toLowerCase().includes(term)) && href !== pathname).slice(0, 7);
  }, [search, pathname, session]);
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("Unable to sign out. Please try again.");
      setSession(null);
      window.location.assign("/login");
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : "Unable to sign out. Please try again.");
      setSigningOut(false);
    }
  }
  const role = (user?.role || "Authorised user").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const currentPage = navigation.find(([, href]) => href === pathname)?.[0] || "Programme workspace";
  const requiredPagePermission = permissionForPath(pathname);
  const pageRestricted = sessionLoaded && Boolean(requiredPagePermission) && !permissions.includes(requiredPagePermission as string);

  // Authentication screens use a focused, standalone layout without programme navigation.
  if (pathname === "/login") return <>{children}</>;
  // Never render protected page content before the current session permissions are known.
  if (!sessionLoaded) return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6"><p className="text-sm font-semibold text-slate-600" role="status">Checking your AGILEMIS access…</p></main>;
  if (!user) return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6"><p className="text-sm text-slate-600" role="status">Redirecting to sign in…</p></main>;

  return (
    <div className="agile-shell">
      <aside className={`agile-sidebar ${open ? "agile-sidebar-open" : ""}`}>
        <Link href="/dashboard" className="agile-brand" onClick={() => setOpen(false)}>
          <span className="agile-brand-mark">✺</span>
          <strong>AGILE<span>MIS</span></strong>
          <small>AGILE Programme Management<br/>Information System</small>
          <b>Zamfara State</b>
        </Link>
        <nav aria-label="Programme modules" className="agile-side-nav">
          {visibleGroups.map(group => {
            const active = group.links.some(([, href]) => pathname === href || (href !== "/" && pathname.startsWith(href + "/")));
            return (
              <details key={group.title} className="agile-nav-group" open={active}>
                <summary><span aria-hidden="true">{group.icon}</span><span>{group.title}</span><span className="agile-nav-chevron" aria-hidden="true">⌄</span></summary>
                <div className="agile-nav-group-links">
                  {group.links.map(([label, href, icon]) => (
                    <Link key={label} href={href} onClick={() => setOpen(false)} aria-current={pathname === href ? "page" : undefined} className={pathname === href ? "agile-nav-active" : ""}>
                      <span aria-hidden="true">{icon}</span>{label}
                    </Link>
                  ))}
                </div>
              </details>
            );
          })}
        </nav>
      </aside>
      {open && <button aria-label="Close navigation" className="agile-scrim" onClick={() => setOpen(false)} />}
      <div className="agile-main">
        <header className="agile-topbar">
          <button className="agile-menu-button" aria-label="Toggle navigation" onClick={() => setOpen(v => !v)}>☰</button>
          <div className="agile-crumb"><b>AGILEMIS</b><span>/</span> {currentPage}</div>
          <div className="agile-search-wrap">
            <div className="agile-search"><span>⌕</span><input id="agile-global-search" aria-label="Search programme modules" value={search} onFocus={() => setSearchOpen(true)} onChange={e => { setSearch(e.target.value); setSearchOpen(true); }} placeholder="Search programme modules..." /><kbd>Ctrl + K</kbd></div>
            {searchOpen && <div className="agile-search-results">{results.length ? results.map(([label, href, icon]) => <Link key={href + label} href={href} onClick={() => { setSearch(""); setSearchOpen(false); }}><span>{icon}</span>{label}<i>↗</i></Link>) : <p>No matching module found.</p>}<button type="button" onClick={() => {setSearch("");setSearchOpen(false);}}>Close search</button></div>}
          </div>
          <div className="agile-user"><span className="agile-avatar">♙</span><span><b>{role}</b><small>{user?.fullName || user?.email || "AGILEMIS user"}</small></span><button type="button" className="agile-signout" onClick={signOut} disabled={signingOut} aria-label="Sign out">{signingOut ? "Signing out…" : "Sign out"}</button>{signOutError && <span className="agile-signout-error" role="alert">{signOutError}</span>}</div>
        </header>
        <div className="agile-content" onClick={() => searchOpen && setSearchOpen(false)}>{pageRestricted ? <main className="mx-auto mt-12 max-w-2xl rounded-xl border bg-white p-8 text-center"><h1 className="text-2xl font-bold text-slate-900">Module access restricted</h1><p className="mt-3 text-slate-600">Your account does not have permission to access this module. Contact your system administrator if you believe this is incorrect.</p><Link className="mt-5 inline-block rounded-lg bg-blue-800 px-5 py-2.5 font-semibold text-white" href="/dashboard">Return to overview</Link></main> : children}</div>
      </div>
    </div>
  );
}
