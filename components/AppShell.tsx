"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const navigation = [
  ["Overview", "/dashboard", "⌂"],
  ["Schools", "/schools", "◇"],
  ["Projects", "/projects", "▱"],
  ["Workplans", "/workplans", "▤"],
  ["Monitoring", "/monitoring", "⌁"],
  ["Infrastructure", "/infrastructure", "▥"],
  ["M&E Indicators", "/indicators", "▥"],
  ["Finance", "/finance", "▣"],
  ["Procurement", "/procurement", "🛒"],
  ["Beneficiaries", "/beneficiaries", "♙"],
  ["Safeguarding", "/safeguarding", "⛨"],
  ["Reports", "/reports", "▧"],
  ["User Management", "/users", "♧"],
] as const;

type Session = { user?: { fullName?: string; role?: string; email?: string } };

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (active) setSession(data); })
      .catch(() => { if (active) setSession(null); });
    return () => { active = false; };
  }, []);
  const user = session?.user;
  const role = (user?.role || "Authorised user").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return (
    <div className="agile-shell">
      <aside className={`agile-sidebar ${open ? "agile-sidebar-open" : ""}`}>
        <Link href="/dashboard" className="agile-brand">
          <span className="agile-brand-mark">✺</span>
          <strong>AGILE<span>MIS</span></strong>
          <small>AGILE Programme Management<br/>Information System</small>
          <b>Zamfara State</b>
        </Link>
        <nav aria-label="Programme modules" className="agile-side-nav">
          {navigation.map(([label, href, icon]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className={href === "/dashboard" ? "agile-nav-active" : ""}>
              <span aria-hidden="true">{icon}</span>{label}{href !== "/dashboard" && <i>›</i>}
            </Link>
          ))}
        </nav>
      </aside>
      {open && <button aria-label="Close navigation" className="agile-scrim" onClick={() => setOpen(false)} />}
      <div className="agile-main">
        <header className="agile-topbar">
          <button className="agile-menu-button" aria-label="Toggle navigation" onClick={() => setOpen(v => !v)}>☰</button>
          <div className="agile-crumb"><b>AGILEMIS</b><span>/</span> Dashboard</div>
          <div className="agile-search"><span>⌕</span><input aria-label="Search" placeholder="Search schools, projects, beneficiaries..." /><kbd>Ctrl + K</kbd></div>
          <div className="agile-user"><span className="agile-avatar">♙</span><span><b>{role}</b><small>{user?.fullName || user?.email || "AGILEMIS user"}</small></span><span>⌄</span></div>
        </header>
        <div className="agile-content">{children}</div>
      </div>
    </div>
  );
}
