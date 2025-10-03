import React, { useEffect, useMemo, useRef, useState } from "react";

// =============================================
// Alcohol Tracker Webapp (es-CL, America/Santiago)
// - Single-file React component
// - LocalStorage persistence
// - Month navigation (prev/next/Today)
// - Checkbox per day (consumió / no consumió)
// - Optional detalle por día (nota)
// - Métricas: conteo mensual y racha actual sin consumo
// - Mobile-first + dark mode
// - CSV export
// - Lightweight PWA (manifest + service worker registered at runtime)
// =============================================

// -------- Utilities --------
const LS_KEY = "alcohol-tracker-v1";

function toISODate(d) {
  // Returns YYYY-MM-DD in local time
  const pad = (n) => String(n).padStart(2, "0");
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  return `${year}-${month}-${day}`;
}

function startOfMonth(d) {
  const x = new Date(d);
  x.setDate(1);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfMonth(d) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + 1);
  x.setDate(0); // last day of previous month
  x.setHours(23, 59, 59, 999);
  return x;
}

function addMonths(d, n) {
  const x = new Date(d);
  x.setDate(1); // avoid month overflow edge cases
  x.setMonth(x.getMonth() + n);
  return x;
}

function getMonthMatrix(viewDate, weekStartsOnMonday = true) {
  // Returns 6x7 grid of Date objects for calendar display
  const first = startOfMonth(viewDate);
  const firstWeekday = first.getDay(); // 0=Sun..6=Sat
  const shift = weekStartsOnMonday ? (firstWeekday === 0 ? 6 : firstWeekday - 1) : firstWeekday;

  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - shift);

  const days = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    days.push(d);
  }
  return days;
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatMonthYear(d, locale = "es-CL") {
  return d.toLocaleDateString(locale, { month: "long", year: "numeric" });
}

function daysInRange(start, end) {
  const out = [];
  const d = new Date(start);
  d.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  while (d <= endDay) {
    out.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// -------- Storage schema --------
// {
//   entries: {
//     "YYYY-MM-DD": { consumed: boolean, note?: string }
//   }
// }

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { entries: {} };
    const parsed = JSON.parse(raw);
    if (!parsed.entries || typeof parsed.entries !== "object") return { entries: {} };
    return parsed;
  } catch (_) {
    return { entries: {} };
  }
}

function saveState(state) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (_) {
    // ignore
  }
}

// -------- CSV Export --------
function exportCSV(entries) {
  const rows = [["Fecha", "Consumió", "Detalle"]];
  const dates = Object.keys(entries).sort();
  for (const date of dates) {
    const e = entries[date];
    rows.push([date, e?.consumed ? "Sí" : "No", (e?.note || "").replace(/\n/g, " ")]);
  }
  const csv = rows.map((r) => r.map((x) => `"${(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const now = new Date();
  const fname = `alcohol-tracker_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.csv`;
  a.download = fname;
  a.click();
  URL.revokeObjectURL(url);
}

// -------- PWA helpers --------
function registerPWA() {
  // Create a minimal manifest via data URL
  const manifest = {
    name: "Consumo Alcohol Tracker",
    short_name: "Alcohol",
    start_url: ".",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#2563eb",
    icons: [
      { src: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 128 128'><rect width='128' height='128' rx='24' fill='%232563eb'/><text x='50%' y='58%' dominant-baseline='middle' text-anchor='middle' font-size='72' fill='white'>✓</text></svg>", sizes: "128x128", type: "image/svg+xml" }
    ]
  };
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = `data:application/json,${encodeURIComponent(JSON.stringify(manifest))}`;
  document.head.appendChild(link);

  // Optional SW (works on localhost/HTTPS). If it bothers you, comment it out safely.
  if ("serviceWorker" in navigator) {
    const swCode = `self.addEventListener('install',e=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))});`;
    const blob = new Blob([swCode], { type: "text/javascript" });
    const swURL = URL.createObjectURL(blob);
    navigator.serviceWorker.register(swURL).catch(() => {});
  }
}

// -------- Components --------
function DayCell({ date, inMonth, today, value, onToggle, onOpenNote }) {
  const id = `day-${toISODate(date)}`;
  const consumed = value?.consumed || false;
  const note = value?.note || "";

  return (
    <div
      className={`flex flex-col rounded-xl p-2 border text-sm select-none transition
      ${inMonth ? "bg-white/70 dark:bg-white/5" : "bg-white/40 dark:bg-white/10 opacity-60"}
      ${today ? "ring-2 ring-blue-500" : ""}
      border-black/10 dark:border-white/10`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className={`font-medium ${today ? "text-blue-600 dark:text-blue-400" : ""}`}>
          {date.getDate()}
        </div>
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-xs border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
          onClick={() => onOpenNote(date)}
          aria-label={`Agregar o ver detalle para el ${date.toLocaleDateString("es-CL")}`}
          title={note ? note : "Agregar detalle"}
        >
          {note ? "📝" : "＋"}
        </button>
      </div>
      <label htmlFor={id} className="flex items-center gap-2 cursor-pointer">
        <input
          id={id}
          type="checkbox"
          className="h-5 w-5"
          checked={consumed}
          onChange={() => onToggle(date)}
          aria-label={`Marcar consumo el ${date.toLocaleDateString("es-CL")}`}
        />
        <span className="text-xs">Consumió</span>
      </label>
    </div>
  );
}

function NoteModal({ open, date, value, onClose, onSave }) {
  const [text, setText] = useState(value?.note || "");
  const textareaRef = useRef(null);

  useEffect(() => {
    setText(value?.note || "");
  }, [value, open]);

  useEffect(() => {
    if (open && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-3">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 shadow-xl border border-black/10 dark:border-white/10">
        <div className="px-5 py-4 border-b border-black/10 dark:border-white/10">
          <h3 className="text-base font-semibold">
            Detalle — {date?.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" })}
          </h3>
        </div>
        <div className="p-5">
          <label className="block text-sm mb-2">¿Qué consumiste? (opcional)</label>
          <textarea
            ref={textareaRef}
            className="w-full h-28 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-800 p-3 text-sm"
            placeholder="Ej: 2 cervezas y 1 copa de vino"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2 px-5 pb-5">
          <button
            className="px-3 py-2 rounded-xl text-sm border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            className="px-3 py-2 rounded-xl text-sm bg-blue-600 hover:bg-blue-700 text-white"
            onClick={() => onSave(text)}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(() => loadState());
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return now;
  });
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDate, setNoteDate] = useState(null);

  // PWA register once
  useEffect(() => {
    registerPWA();
  }, []);

  // Persist state
  useEffect(() => {
    saveState(state);
  }, [state]);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const days = useMemo(() => getMonthMatrix(viewDate, true), [viewDate]);

  // Metrics for current month
  const monthMetrics = useMemo(() => {
    const inMonthDays = days.filter((d) => d.getMonth() === viewDate.getMonth());
    let yes = 0;
    let no = 0;
    inMonthDays.forEach((d) => {
      const key = toISODate(d);
      const consumed = !!state.entries[key]?.consumed;
      if (consumed) yes++; else no++;
    });
    return { yes, no, total: inMonthDays.length };
  }, [days, viewDate, state.entries]);

  // Current streak of alcohol-free days up to today
  const currentStreak = useMemo(() => {
    const entries = state.entries || {};
    let streak = 0;
    let d = new Date(today);
    while (true) {
      const key = toISODate(d);
      const consumed = !!entries[key]?.consumed;
      if (consumed) break;
      streak++;
      d.setDate(d.getDate() - 1);
      if (streak > 5000) break; // safety
    }
    return streak;
  }, [state.entries, today]);

  // Alert: >= 3 días con consumo en últimos 7 días (ventana móvil)
  function countConsumedBetween(startDate, endDate, entries) {
    const start = new Date(startDate); start.setHours(0,0,0,0);
    const end = new Date(endDate); end.setHours(0,0,0,0);
    let count = 0;
    const d = new Date(start);
    while (d <= end) {
      const key = toISODate(d);
      if (entries[key]?.consumed) count++;
      d.setDate(d.getDate() + 1);
    }
    return count;
  }

  const last7Alert = useMemo(() => {
    const end = new Date(today);
    const start = new Date(today); start.setDate(start.getDate() - 6);
    const cnt = countConsumedBetween(start, end, state.entries);
    return { triggered: cnt >= 3, count: cnt, start, end };
  }, [state.entries, today]);

  const weekdayLabels = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]; // week starts Monday

  function openNote(date) {
    setNoteDate(date);
    setNoteOpen(true);
  }

  function saveNote(text) {
    if (!noteDate) return;
    const key = toISODate(noteDate);
    setState((s) => ({
      ...s,
      entries: {
        ...s.entries,
        [key]: { ...s.entries[key], note: text }
      }
    }));
    setNoteOpen(false);
  }

  function toggleDay(date) {
    const key = toISODate(date);
    setState((s) => {
      const curr = s.entries[key] || { consumed: false, note: "" };
      const next = { ...curr, consumed: !curr.consumed };
      return { ...s, entries: { ...s.entries, [key]: next } };
    });
  }

  function clearMonth() {
    if (!confirm("¿Limpiar marcas de este mes?")) return;
    const start = startOfMonth(viewDate);
    const end = endOfMonth(viewDate);
    setState((s) => {
      const next = { ...s.entries };
      daysInRange(start, end).forEach((d) => delete next[toISODate(d)]);
      return { entries: next };
    });
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="mx-auto max-w-3xl p-4 sm:p-6">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Registro de Consumo</h1>
          <div className="flex gap-2">
            <button
              className="px-3 py-2 rounded-xl text-sm border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
              onClick={() => exportCSV(state.entries)}
              title="Exportar CSV"
            >
              Exportar CSV
            </button>
            <button
              className="px-3 py-2 rounded-xl text-sm border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
              onClick={clearMonth}
            >
              Limpiar mes
            </button>
          </div>
        </header>

        {/* Alerts */}
        {last7Alert.triggered && (
          <div className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm" role="alert" aria-live="polite">
            <div className="font-semibold mb-1">Alerta de consumo</div>
            En los últimos 7 días ({last7Alert.start.toLocaleDateString("es-CL")} – {last7Alert.end.toLocaleDateString("es-CL")}) hubo <span className="font-semibold">{last7Alert.count}</span> días con consumo.
          </div>
        )}

        {/* Month Nav */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <button
              className="rounded-xl px-3 py-2 border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
              onClick={() => setViewDate((d) => addMonths(d, -1))}
              aria-label="Mes anterior"
            >
              ←
            </button>
            <div className="text-lg font-semibold capitalize">
              {formatMonthYear(viewDate)}
            </div>
            <button
              className="rounded-xl px-3 py-2 border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
              onClick={() => setViewDate((d) => addMonths(d, 1))}
              aria-label="Mes siguiente"
            >
              →
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="rounded-xl px-3 py-2 border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10"
              onClick={() => setViewDate(new Date())}
            >
              Hoy
            </button>
          </div>
        </div>

        {/* Metrics */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          <div className="rounded-2xl p-3 border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/5">
            <div className="text-xs opacity-80">Días del mes</div>
            <div className="text-xl font-semibold">{monthMetrics.total}</div>
          </div>
          <div className="rounded-2xl p-3 border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/5">
            <div className="text-xs opacity-80">Con consumo</div>
            <div className="text-xl font-semibold">{monthMetrics.yes}</div>
          </div>
          <div className="rounded-2xl p-3 border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/5">
            <div className="text-xs opacity-80">Sin consumo</div>
            <div className="text-xl font-semibold">{monthMetrics.no}</div>
          </div>
          <div className="rounded-2xl p-3 border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/5">
            <div className="text-xs opacity-80">Racha actual sin consumo</div>
            <div className="text-xl font-semibold">{currentStreak} días</div>
          </div>
        </section>

        {/* Week headers */}
        <div className="grid grid-cols-7 gap-2 mb-1 text-xs uppercase tracking-wide opacity-70">
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((w) => (
            <div key={w} className="px-2 py-1">{w}</div>
          ))}
        </div>

        {/* Calendar grid */}
        <div className="grid grid-cols-7 gap-2">
          {days.map((d, i) => (
            <DayCell
              key={i}
              date={d}
              inMonth={d.getMonth() === viewDate.getMonth()}
              today={isSameDay(d, today)}
              value={state.entries[toISODate(d)]}
              onToggle={toggleDay}
              onOpenNote={openNote}
            />
          ))}
        </div>

        <p className="mt-6 text-xs opacity-60 leading-relaxed">
          Privado: todos los datos se guardan localmente en tu navegador (localStorage). Puedes exportarlos en CSV cuando quieras.
        </p>
      </div>

      <NoteModal
        open={noteOpen}
        date={noteDate}
        value={noteDate ? state.entries[toISODate(noteDate)] : null}
        onClose={() => setNoteOpen(false)}
        onSave={saveNote}
      />
    </div>
  );
}
