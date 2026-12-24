"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";

const links = [
  { href: "/", label: "Overview", match: (p: string) => p === "/" },
  { href: "/jobs", label: "Jobs", match: (p: string) => p.startsWith("/jobs") },
  {
    href: "/pipeline",
    label: "Pipeline",
    match: (p: string) =>
      p.startsWith("/pipeline") || p.startsWith("/review") || p.startsWith("/applications") || p.startsWith("/insight"),
  },
  { href: "/warmup", label: "Warmup", match: (p: string) => p.startsWith("/warmup") },
  { href: "/profile", label: "Profile & CVs", match: (p: string) => p.startsWith("/profile") || p.startsWith("/cvs") },
  { href: "/settings", label: "Settings", match: (p: string) => p.startsWith("/settings") },
];

export function Nav() {
  const pathname = usePathname() || "/";
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand" aria-label="Job20 home">
          <span className="brand-mark" aria-hidden="true">20</span>
          <span className="brand-name">Job20</span>
        </Link>
        <nav className="nav" aria-label="Primary">
          {links.map((link) => {
            const active = link.match(pathname);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`nav-link${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
