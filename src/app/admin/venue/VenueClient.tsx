"use client";

import Link from "next/link";
import { useState } from "react";

const SWATCHES: { name: string; hex: string }[] = [
  { name: "Charcoal", hex: "#273344" },
  { name: "Slate", hex: "#475569" },
  { name: "Navy", hex: "#1e3a8a" },
  { name: "Indigo", hex: "#4338ca" },
  { name: "Purple", hex: "#6d28d9" },
  { name: "Teal", hex: "#0f766e" },
  { name: "Green", hex: "#15803d" },
  { name: "Amber", hex: "#b45309" },
  { name: "Pink", hex: "#be185d" },
  { name: "Red", hex: "#b91c1c" },
];

export default function VenueClient({
  initialColor,
  initialEmoji,
}: {
  initialColor: string;
  initialEmoji: string;
}) {
  const [color, setColor] = useState(initialColor);
  const [saved, setSaved] = useState(initialColor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const dirty = color.toLowerCase() !== saved.toLowerCase();

  async function save() {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "venue9thColor", value: color }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Could not save");
      } else {
        setSaved(color);
        setDone(true);
        setTimeout(() => setDone(false), 3000);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-6"
      >
        ← Admin
      </Link>

      <div className="mb-8">
        <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 text-xs font-medium px-2.5 py-1 rounded-full mb-3">
          🔐 Admin
        </span>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">9th Floor colour</h1>
        <p className="text-gray-500 text-sm">
          All 9th Floor events show in this one colour on the calendar. Change it anytime —
          it takes effect as soon as you save.
        </p>
      </div>

      {/* Swatches + custom */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">
          Pick a colour
        </p>
        <div className="flex flex-wrap gap-2.5 mb-5">
          {SWATCHES.map((s) => (
            <button
              key={s.hex}
              type="button"
              onClick={() => setColor(s.hex)}
              title={s.name}
              aria-label={s.name}
              className={`w-9 h-9 rounded-lg transition ${
                color.toLowerCase() === s.hex.toLowerCase()
                  ? "ring-2 ring-offset-2 ring-gray-900"
                  : "hover:scale-110"
              }`}
              style={{ background: s.hex }}
            />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-gray-600">Custom</span>
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#1e3a8a"}
            onChange={(e) => setColor(e.target.value)}
            className="w-10 h-8 rounded border border-gray-200 cursor-pointer p-0"
            aria-label="Custom colour picker"
          />
          <input
            type="text"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            placeholder="#1e3a8a"
            className="w-28 px-2 py-1.5 border border-gray-200 rounded-md text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none"
            aria-label="Colour hex"
          />
        </div>
      </div>

      {/* Preview */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">
          Preview
        </p>
        <div className="flex flex-wrap gap-2 items-center">
          <span
            className="inline-flex items-center text-white text-[11px] font-medium rounded px-2 py-1"
            style={{ background: color }}
          >
            Team Offsite · Nick
          </span>
          <span
            className="inline-flex items-center text-white text-[11px] font-medium rounded px-2 py-1"
            style={{ background: color }}
          >
            Client Pitch
          </span>
          <span
            className="text-[10px] font-bold uppercase tracking-wide text-white rounded px-2 py-0.5"
            style={{ background: color }}
          >
            9th Floor
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={save}
          disabled={busy || !dirty}
          className="bg-blue-600 text-white text-sm font-semibold px-5 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : dirty ? "Save colour" : "Saved"}
        </button>
        {done && (
          <span className="text-sm text-emerald-600 font-medium">
            ✓ Saved — 9th Floor events now use this colour.
          </span>
        )}
        {error && <span className="text-sm text-rose-600">{error}</span>}
      </div>

      <EmojiSetting initial={initialEmoji} />
    </div>
  );
}

const EMOJI_CHOICES = ["🔺", "🔷", "🟣", "🟠", "⭐", "📍", "🏢", "9️⃣"];

function EmojiSetting({ initial }: { initial: string }) {
  const [emoji, setEmoji] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dirty = emoji.trim() !== saved;

  async function save() {
    const value = emoji.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "venue9thEmoji", value }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Could not save");
      } else {
        setSaved(value);
        setMsg(
          data.resynced
            ? `✓ Saved — updating ${data.resynced} 9th Floor ${data.resynced === 1 ? "entry" : "entries"} on the FD Calendar.`
            : "✓ Saved — new 9th Floor bookings will use it.",
        );
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 mt-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
        Google Calendar emoji
      </p>
      <p className="text-sm text-gray-500 mb-4">
        Confirmed 9th Floor bookings appear on the FD Calendar as{" "}
        <span className="font-semibold text-gray-800">{emoji || "?"} Event name [9TH FLOOR]</span>.
        BIG Hall bookings keep ✅.
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        {EMOJI_CHOICES.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => setEmoji(e)}
            aria-label={`Use ${e}`}
            className={`w-10 h-10 rounded-lg text-xl border transition ${
              emoji === e ? "border-gray-900 ring-2 ring-gray-900" : "border-gray-200 hover:border-gray-400"
            }`}
          >
            {e}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="ninth-emoji" className="text-xs font-semibold text-gray-600">
          Or paste any emoji
        </label>
        <input
          id="ninth-emoji"
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          className="w-20 px-2 py-1.5 border border-gray-200 rounded-md text-lg text-center focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <button
          onClick={save}
          disabled={busy || !dirty || !emoji.trim()}
          className="bg-blue-600 text-white text-sm font-semibold px-5 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : dirty ? "Save emoji" : "Saved"}
        </button>
      </div>
      {msg && <p className="text-sm text-emerald-700 mt-3">{msg}</p>}
      {error && <p className="text-sm text-rose-600 mt-3">{error}</p>}
    </div>
  );
}
