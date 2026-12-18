"use client";

import { useEffect, useRef, useState } from "react";

const CHECK_EVERY_MS = 2 * 60 * 1000;

async function fetchVersion(): Promise<string | null> {
  try {
    const res = await fetch("/api/version", { cache: "no-store" });
    const data = await res.json();
    return typeof data.version === "string" ? data.version : null;
  } catch {
    return null;
  }
}

// Shows a "new update" bar when a newer version of the app goes live while
// the page is open. Checks every 2 minutes and whenever the tab regains focus.
export default function UpdateBanner() {
  const loaded = useRef<string | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    let stopped = false;

    async function check() {
      const v = await fetchVersion();
      if (stopped || !v) return;
      if (loaded.current === null) loaded.current = v;
      else if (v !== loaded.current) setHasUpdate(true);
    }

    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!hasUpdate) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-blue-600 text-white text-sm"
    >
      <div className="max-w-6xl mx-auto px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span>✨ A new update is available.</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="bg-white text-blue-700 font-semibold px-3 py-1 rounded-md hover:bg-blue-50"
        >
          Refresh
        </button>
        <button
          type="button"
          onClick={() => setHasUpdate(false)}
          className="text-blue-100 hover:text-white text-xs underline"
        >
          Later
        </button>
      </div>
    </div>
  );
}
