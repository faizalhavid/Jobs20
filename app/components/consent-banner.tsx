"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "./ui";

export function ConsentBanner() {
  const pathname = usePathname() || "/";
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState<"full" | "ocr_only" | null>(null);

  useEffect(() => {
    if (pathname === "/login" || pathname === "/welcome") return;
    let alive = true;
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && d.trainConsent === null) setVisible(true);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [pathname]);

  async function choose(consent: "full" | "ocr_only") {
    setSaving(consent);
    try {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ trainConsent: consent }),
      });
      if (r.ok) setVisible(false);
    } finally {
      setSaving(null);
    }
  }

  if (!visible || pathname === "/login" || pathname === "/welcome") return null;

  return (
    <div className="toast-viewport" style={{ left: 20, right: 20, maxWidth: 680, margin: "0 auto" }} role="dialog" aria-label="Persetujuan data training">
      <div className="panel" style={{ pointerEvents: "auto", padding: 16 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--ink)" }}>Persetujuan data training Job20</div>
            <p className="meta" style={{ marginTop: 4, lineHeight: 1.5 }}>
              Apakah kamu bersedia diff perbandingan draft email digunakan untuk meningkatkan kualitas drafting? Jika tidak setuju, kami hanya menyimpan diff perbaikan OCR.
            </p>
          </div>
          <div className="btn-row">
            <Button size="sm" loading={saving === "full"} disabled={saving !== null} onClick={() => choose("full")}>
              Setuju (OCR + Draft)
            </Button>
            <Button size="sm" variant="secondary" loading={saving === "ocr_only"} disabled={saving !== null} onClick={() => choose("ocr_only")}>
              Hanya OCR
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
