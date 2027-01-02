<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
<title>Trescon Enterprises — QR Attendance</title>
<meta name="theme-color" content="#1d5ce6">
<link rel="manifest" href="./manifest.webmanifest">
<script src="https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800;900&display=swap" rel="stylesheet">
<style>
:root {
  --bg: #f1f5f9;
  --surface: #ffffff;
  --card: #ffffff;
  --ink: #0f172a;
  --muted: #64748b;
  --line: #e2e8f0;
  --soft: #f8fafc;
  --pill: #f1f5f9;
  --primary: #2563eb;
  --shadow: 0 12px 30px rgba(15, 23, 42, 0.08);
  --ui-scale: 1.00;
  --active-color: #16a34a;
}
:root.dark {
  --bg: #18181b;
  --surface: #202024;
  --card: #28282d;
  --ink: #f4f4f5;
  --muted: #b3b3bc;
  --line: #383840;
  --soft: #242429;
  --pill: #32323a;
}
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  -webkit-tap-highlight-color: transparent;
}
html, body {
  width: 100%;
  height: 100%;
  position: fixed;
  inset: 0;
  overflow: hidden;
  -webkit-text-size-adjust: 100%;
}
body {
  color: var(--ink);
  font-size: 13.5px;
  background: var(--bg);
}

.app-shell {
  width: 100%;
  max-width: 480px;
  height: 100%;
  position: fixed;
  inset: 0;
  margin: 0 auto;
  background: var(--surface);
  border-left: 1px solid var(--line);
  border-right: 1px solid var(--line);
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

@media (max-width: 480px) {
  .app-shell {
    max-width: 100%;
    border-left: none;
    border-right: none;
    box-shadow: none;
  }
}

/* Header */
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 10px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
  flex-shrink: 0;
  zoom: var(--ui-scale);
}
.brand { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1; }
.logo { width: 36px; height: 36px; flex-shrink: 0; border-radius: 10px; overflow: hidden; }
.logo svg { width: 100%; height: 100%; display: block; }
.brand-text { min-width: 0; }
.brand h1 { font-size: 15px; font-weight: 800; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.brand-tag { font-size: 10.5px; color: var(--muted); font-weight: 600; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.header-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.net-dot-wrap {
  width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
  border-radius: 999px; background: var(--soft); border: 1px solid var(--line);
}
.live-dot {
  width: 8px; height: 8px; border-radius: 50%; background: #16a34a; display: inline-block;
  box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.55);
  animation: dotPulseGreen 1.8s ease-in-out infinite;
}
.net-dot-wrap.offline .live-dot {
  background: #dc2626;
  box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55);
  animation: dotPulseRed 1.8s ease-in-out infinite;
}
.net-dot-wrap.syncing .live-dot {
  background: #f59e0b;
}
@keyframes dotPulseGreen {
  0%, 100% { box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.55); opacity: 1; }
  50% { box-shadow: 0 0 0 5px rgba(22, 163, 74, 0); opacity: 0.8; }
}
@keyframes dotPulseRed {
  0%, 100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55); opacity: 1; }
  50% { box-shadow: 0 0 0 5px rgba(220, 38, 38, 0); opacity: 0.8; }
}
.icon-btn, .menu-btn {
  width: 34px; height: 34px; border-radius: 9px; border: 1px solid var(--line);
  background: var(--card); color: var(--ink); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}
.icon-btn:active, .menu-btn:active { transform: scale(0.94); }
.icon-btn.spinning svg { animation: ptrSpin 0.7s linear infinite; }
@keyframes ptrSpin { to { transform: rotate(360deg); } }

/* Pages */
.pages-wrap { flex: 1; min-height: 0; position: relative; overflow: hidden; display: flex; flex-direction: column; }
.page {
  display: none;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 10px 11px 10px;
  zoom: var(--ui-scale);
}
.page.active { display: flex; flex-direction: column; gap: 9px; }

/* KPI Row 1 */
.kpi-row-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  flex-shrink: 0;
}
.kpi-simple {
  position: relative;
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 10px 8px 9px;
  text-align: center;
  cursor: pointer;
  color: var(--ink);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.14s ease;
}
.kpi-simple[data-kpi="all"]    { --bar: #0f172a; --num: #0f172a; }
.kpi-simple[data-kpi="salary"] { --bar: #2563eb; --num: #2563eb; }
.kpi-simple[data-kpi="daily"]  { --bar: #7c3aed; --num: #7c3aed; }
:root.dark .kpi-simple[data-kpi="all"]    { --bar: #e2e8f0; --num: #f8fafc; }
:root.dark .kpi-simple[data-kpi="salary"] { --bar: #60a5fa; --num: #60a5fa; }
:root.dark .kpi-simple[data-kpi="daily"]  { --bar: #a78bfa; --num: #a78bfa; }
.k-title { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: var(--muted); letter-spacing: 0.04em; }
.k-val { font-size: 22px; font-weight: 800; color: var(--num); line-height: 1.15; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
.k-sub { font-size: 9px; font-weight: 500; color: var(--muted); }
.kpi-simple.active { border-color: var(--bar); box-shadow: 0 0 0 1.5px var(--bar), 0 6px 16px rgba(15, 23, 42, 0.08); transform: translateY(-1px); }

/* KPI Row 2 */
.kpi-split-card {
  position: relative;
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 8px 6px 6px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.14s ease;
}
.kpi-split-card[data-kpi="working"] { --bar: #16a34a; --num: #16a34a; }
.kpi-split-card[data-kpi="out"]     { --bar: #2563eb; --num: #2563eb; }
.kpi-split-card[data-kpi="absent"]  { --bar: #dc2626; --num: #dc2626; }
:root.dark .kpi-split-card[data-kpi="working"] { --num: #4ade80; }
:root.dark .kpi-split-card[data-kpi="out"]     { --num: #60a5fa; }
:root.dark .kpi-split-card[data-kpi="absent"]  { --num: #f87171; }
.kpi-split-card.active { border-color: var(--bar); box-shadow: 0 0 0 1.5px var(--bar), 0 6px 16px rgba(15, 23, 42, 0.08); transform: translateY(-1px); }
.kpi-split-head { display: flex; flex-direction: column; align-items: center; gap: 1px; cursor: pointer; }
.split-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
.split-btn {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 4px 2px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--soft); color: var(--muted); font-size: 8.5px; font-weight: 700;
  cursor: pointer; transition: all 0.15s ease;
}
.split-btn strong { font-size: 11.5px; color: var(--ink); line-height: 1.1; font-variant-numeric: tabular-nums; }
.split-btn.active { border-color: var(--bar); background: var(--card); color: var(--num); box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08); }
.split-btn.active strong { color: var(--num); }

/* Break Bar */
.break-bar {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 9px 11px;
  flex-shrink: 0;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.break-bar::before {
  content: '';
  position: absolute;
  left: 0; top: 0; bottom: 0; width: 3.5px; background: #f59e0b;
}
.break-summary {
  display: flex; align-items: center; gap: 9px; cursor: pointer;
  padding: 2px 6px 2px 4px; border-radius: 8px; border: none; background: transparent;
  color: var(--ink); flex-shrink: 0;
}
.break-summary.active .break-badge-num { background: #f59e0b; color: #ffffff; }
.break-badge-num {
  width: 34px; height: 34px; border-radius: 10px; background: #fef3c7; color: #d97706;
  font-size: 16px; font-weight: 800; display: flex; align-items: center; justify-content: center;
  font-variant-numeric: tabular-nums; transition: background 0.2s ease, color 0.2s ease;
}
:root.dark .break-badge-num { background: rgba(245, 158, 11, 0.2); color: #fbbf24; }
.break-summary-text { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2; gap: 3px; }
.break-summary-title { font-size: 11px; font-weight: 800; color: var(--ink); }
.break-summary-sub { font-size: 9px; font-weight: 600; color: var(--muted); }
.break-seg {
  display: flex; align-items: center; gap: 6px; background: transparent; padding: 0;
  border-radius: 10px; border: none; flex: 1; max-width: 220px;
}
.break-seg-btn {
  flex: 1; display: flex; align-items: center; justify-content: center; gap: 5px;
  padding: 7px 10px; border-radius: 9px; border: 1.5px solid transparent;
  font-size: 10.5px; font-weight: 800; cursor: pointer; white-space: nowrap;
  transition: all 0.18s ease;
}
.break-seg-btn strong { font-size: 13px; font-weight: 800; font-variant-numeric: tabular-nums; }
.break-seg-btn.on { background: #fff8f1; border-color: #fed7aa; color: #c2410c; }
.break-seg-btn.on strong { color: #ea580c; }
.break-seg-btn.ret { background: #f7f5ff; border-color: #ddd6fe; color: #6d28d9; }
.break-seg-btn.ret strong { color: #7c3aed; }
.break-seg-btn.on.active { background: #ffedd5; border-color: #fb923c; color: #9a3412; box-shadow: 0 2px 6px rgba(234, 88, 12, 0.14); }
.break-seg-btn.ret.active { background: #ede9fe; border-color: #a78bfa; color: #5b21b6; box-shadow: 0 2px 6px rgba(124, 58, 237, 0.14); }
:root.dark .break-seg-btn.on { background: rgba(249, 115, 22, 0.12); border-color: rgba(251, 146, 60, 0.28); color: #fdba74; }
:root.dark .break-seg-btn.ret { background: rgba(139, 92, 246, 0.12); border-color: rgba(196, 181, 253, 0.28); color: #ddd6fe; }

/* Panels & Fixed-Header Tables */
.panel { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px; flex-shrink: 0; }
.panel-grow { flex: 1; min-height: 180px; display: flex; flex-direction: column; overflow: hidden; }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; flex-shrink: 0; }
.panel-head h2 { font-size: 14px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.date-pill { font-size: 10.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: var(--pill); border: 1px solid var(--line); font-variant-numeric: tabular-nums; flex-shrink: 0; }
.search-box { position: relative; display: flex; align-items: center; margin-bottom: 8px; flex-shrink: 0; }
.search-input {
  width: 100%; padding: 8px 34px 8px 10px; border-radius: 9px;
  border: 1px solid var(--line); background: var(--soft); color: var(--ink);
  font-size: 12.5px; font-weight: 500; outline: none;
}
.search-input::placeholder { font-size: 11px; color: var(--muted); opacity: 0.85; }
.search-input:focus { border-color: var(--primary); }
.search-clear {
  position: absolute; right: 5px; width: 24px; height: 24px; border-radius: 7px;
  border: none; background: var(--pill); color: var(--muted); font-size: 15px; font-weight: 800; line-height: 1;
  display: none; align-items: center; justify-content: center; cursor: pointer;
}
.search-clear.show { display: inline-flex; }

.table-card-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  overflow: hidden;
}
.table-head-fixed {
  flex-shrink: 0;
  background: var(--soft);
  border-bottom: 1.5px solid var(--line);
}
:root.dark .table-head-fixed { background: #242429; border-bottom-color: #383840; }
.table-body-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
}
.excel-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 11.5px;
}
.excel-table th {
  color: var(--ink);
  font-size: 9.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 9px 8px;
  text-align: left;
  white-space: nowrap;
}
.excel-table td {
  padding: 9px 8px;
  vertical-align: middle;
  border-bottom: 1px solid var(--line);
}
.excel-table tbody tr:last-child td { border-bottom: none; }
.excel-table tbody tr:hover { background: #f0f6ff; }
:root.dark .excel-table tbody tr:hover { background: rgba(255, 255, 255, 0.05); }

/* Auto-hide scrollbar for Daily Punches */
.auto-hide-scroll {
  scrollbar-width: none;
}
.auto-hide-scroll::-webkit-scrollbar {
  width: 4px;
}
.auto-hide-scroll::-webkit-scrollbar-thumb {
  background: transparent;
  border-radius: 99px;
}
.auto-hide-scroll.is-scrolling {
  scrollbar-width: thin;
}
.auto-hide-scroll.is-scrolling::-webkit-scrollbar-thumb {
  background: rgba(100, 116, 139, 0.45);
}

.t-emp-name { font-weight: 700; color: var(--ink); line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-emp-sub { font-size: 9.8px; color: var(--muted); margin-top: 1.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.emp-id-pill {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 2.5px 7px; border-radius: 6px;
  background: var(--pill); border: 1px solid var(--line); color: var(--ink);
  font-size: 10px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap;
}
.queued-tag {
  margin-left: 5px; font-size: 8.5px; font-weight: 800; padding: 1px 5px; border-radius: 4px;
  background: #fef3c7; color: #b45309;
}

.badge { display: inline-flex; align-items: center; gap: 4px; padding: 2.5px 7.5px; border-radius: 999px; font-size: 9.5px; font-weight: 700; white-space: nowrap; }
.badge-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.badge.working { background: #dcfce7; color: #15803d; }
.badge.break { background: #fef3c7; color: #b45309; }
.badge.return { background: #ede9fe; color: #6d28d9; }
.badge.out { background: #dbeafe; color: #1d4ed8; }
.badge.absent { background: #fee2e2; color: #b91c1c; }
.badge.gateout { background: #ffe4e6; color: #be123c; }
.badge.gatein { background: #ccfbf1; color: #0f766e; }
:root.dark .badge.working { background: rgba(22, 163, 74, 0.2); color: #4ade80; }
:root.dark .badge.break { background: rgba(245, 158, 11, 0.2); color: #fbbf24; }
:root.dark .badge.return { background: rgba(124, 58, 237, 0.2); color: #c4b5fd; }
:root.dark .badge.out { background: rgba(37, 99, 235, 0.22); color: #60a5fa; }
:root.dark .badge.absent { background: rgba(220, 38, 38, 0.22); color: #f87171; }
:root.dark .badge.gateout { background: rgba(225, 29, 72, 0.22); color: #fb7185; }
:root.dark .badge.gatein { background: rgba(13, 148, 136, 0.22); color: #5eead4; }
.gate-reason-sub { font-size: 9px; font-weight: 600; color: var(--muted); margin-top: 2px; line-height: 1.1; padding-left: 2px; }

/* Attendance Page */
.action-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; margin-bottom: 7px; }
.act-card {
  position: relative; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  padding: 9px 6px 8px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--ink); text-align: center; cursor: pointer;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  transition: transform 0.14s ease, box-shadow 0.16s ease, border-color 0.16s ease;
  user-select: none; -webkit-user-select: none;
}
.act-card.in   { --bar: #16a34a; --num: #16a34a; }
.act-card.out  { --bar: #2563eb; --num: #2563eb; }
.act-card.brk  { --bar: #f59e0b; --num: #d97706; }
.act-card.brko { --bar: #7c3aed; --num: #7c3aed; }
.act-card.gout { --bar: #e11d48; --num: #e11d48; }
.act-card.gin  { --bar: #0d9488; --num: #0d9488; }
:root.dark .act-card.in   { --num: #4ade80; }
:root.dark .act-card.out  { --num: #60a5fa; }
:root.dark .act-card.brk  { --num: #fbbf24; }
:root.dark .act-card.brko { --num: #c4b5fd; }
:root.dark .act-card.gout { --num: #fb7185; }
:root.dark .act-card.gin  { --num: #5eead4; }
.act-title { font-size: 9px; font-weight: 700; text-transform: uppercase; color: var(--muted); letter-spacing: 0.03em; }
.act-count { font-size: 17px; font-weight: 800; line-height: 1.1; color: var(--num); font-variant-numeric: tabular-nums; }
.act-sub { font-size: 8px; font-weight: 500; color: var(--muted); }
.act-card.active { border-color: var(--bar); box-shadow: 0 0 0 1.5px var(--bar), 0 6px 14px rgba(15, 23, 42, 0.08); transform: translateY(-1px); }

/* Gate Out Sub Buttons */
.gate-out-sub {
  display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 7px;
  background: var(--soft); padding: 4px; border-radius: 10px; border: 1px solid var(--line);
  opacity: 0.45; pointer-events: none; filter: grayscale(1);
  transition: opacity 0.18s ease, filter 0.18s ease;
}
.gate-out-sub.open {
  opacity: 1; pointer-events: auto; filter: none;
}
.gate-sub-btn {
  padding: 7px 8px; border-radius: 7px; border: 1px solid var(--line); background: var(--card);
  color: var(--muted); font-size: 11px; font-weight: 800; cursor: pointer;
  transition: all 0.16s ease;
}
.gate-sub-btn[data-reason="Factory Work"].active {
  background: #dcfce7;
  color: #166534;
  border-color: #4ade80;
  box-shadow: 0 1px 4px rgba(22, 163, 74, 0.18);
}
.gate-sub-btn[data-reason="Personal Work"].active {
  background: #fee2e2;
  color: #991b1b;
  border-color: #f87171;
  box-shadow: 0 1px 4px rgba(220, 38, 38, 0.18);
}
:root.dark .gate-sub-btn[data-reason="Factory Work"].active {
  background: rgba(22, 163, 74, 0.28);
  color: #bbf7d0;
  border-color: #4ade80;
}
:root.dark .gate-sub-btn[data-reason="Personal Work"].active {
  background: rgba(220, 38, 38, 0.28);
  color: #fecaca;
  border-color: #f87171;
}

/* Mode Switcher */
.mode-switch {
  display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
  background: var(--soft); padding: 4px; border-radius: 11px; border: 1px solid var(--line);
}
.mode-tab {
  padding: 7px 10px; border-radius: 8px; border: 1px solid transparent;
  background: transparent; color: var(--muted); font-size: 11.5px; font-weight: 800;
  cursor: pointer; transition: all 0.15s ease;
}
.mode-tab.active {
  background: var(--card); color: var(--primary); border-color: var(--line);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}
.mode-viewport { width: 100%; overflow: hidden; touch-action: pan-y; }
.mode-track {
  display: flex; width: 200%; transform: translate3d(0%, 0, 0);
  transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1); will-change: transform;
}
.mode-track.dragging { transition: none; }
.mode-pane { width: 50%; flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; padding: 1px; }

/* ALWAYS-VISIBLE STANDBY SCANNER CARD (Full-Frame Camera) */
.scanner-card {
  border: 1.5px solid var(--line);
  border-radius: 16px;
  padding: 10px;
  background: var(--soft);
  display: flex;
  flex-direction: column;
  gap: 9px;
  transition: border-color 0.22s ease, box-shadow 0.22s ease;
}
.scanner-card.is-live {
  border-color: var(--active-color);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--active-color) 18%, transparent);
}
.cam-top-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cam-status-badge {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
  background: var(--pill); color: var(--muted); font-size: 10.5px; font-weight: 800;
  transition: all 0.2s ease;
}
.cam-status-dot { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; }
.scanner-card.is-live .cam-status-badge {
  background: color-mix(in srgb, var(--active-color) 15%, white);
  color: var(--active-color);
}
.scanner-card.is-live .cam-status-dot {
  background: var(--active-color);
  animation: pulseDot 1.4s infinite;
}
@keyframes pulseDot {
  0% { box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.5); }
  70% { box-shadow: 0 0 0 6px rgba(22, 163, 74, 0); }
  100% { box-shadow: 0 0 0 0 rgba(22, 163, 74, 0); }
}
.btn-stop-cam {
  padding: 4px 10px; border-radius: 7px; border: 1px solid #fecdd3; background: #fff1f2;
  color: #be123c; font-size: 11px; font-weight: 800; cursor: pointer;
  opacity: 0.4; pointer-events: none; transition: all 0.18s ease;
}
.scanner-card.is-live .btn-stop-cam { opacity: 1; pointer-events: auto; }

.scanner-viewport {
  position: relative;
  width: 100%;
  height: 230px;
  border-radius: 12px;
  overflow: hidden;
  background: radial-gradient(circle at center, #1e293b 0%, #0f172a 100%);
}
#qr-reader {
  position: absolute !important;
  inset: 0 !important;
  z-index: 1;
  width: 100% !important;
  height: 100% !important;
  border-radius: 12px;
  overflow: hidden;
  display: none;
  border: none !important;
  padding: 0 !important;
  margin: 0 !important;
}
.scanner-card.is-live #qr-reader { display: block; }
#qr-reader > div,
#qr-reader__scan_region {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  padding: 0 !important;
  margin: 0 !important;
  display: block !important;
}
#qr-reader video {
  position: absolute !important;
  top: 0 !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  width: 100% !important;
  height: 100% !important;
  min-width: 100% !important;
  min-height: 100% !important;
  max-width: none !important;
  object-fit: cover !important;
  transform: none !important;
  border-radius: 12px;
  display: block !important;
}
#qr-shaded-region { display: none !important; opacity: 0 !important; border: none !important; }

.standby-ui {
  position: absolute; inset: 0; z-index: 2;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px;
  color: #cbd5e1; text-align: center; padding: 18px;
  transition: opacity 0.2s ease;
}
.scanner-card.is-live .standby-ui { opacity: 0; pointer-events: none; }
.standby-icon {
  width: 52px; height: 52px; border-radius: 14px;
  background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.14);
  display: flex; align-items: center; justify-content: center; color: #e2e8f0;
}
.standby-title { font-size: 13.5px; font-weight: 700; color: #f8fafc; }
.standby-sub { font-size: 10.5px; color: #94a3b8; max-width: 220px; line-height: 1.4; }

.corner {
  position: absolute; z-index: 3; width: 26px; height: 26px;
  border-color: rgba(255, 255, 255, 0.3); border-style: solid; pointer-events: none;
  transition: border-color 0.2s ease;
}
.scanner-card.is-live .corner { border-color: var(--active-color); }
.corner.tl { top: 14px; left: 14px; border-width: 3.5px 0 0 3.5px; border-top-left-radius: 8px; }
.corner.tr { top: 14px; right: 14px; border-width: 3.5px 3.5px 0 0; border-top-right-radius: 8px; }
.corner.bl { bottom: 14px; left: 14px; border-width: 0 0 3.5px 3.5px; border-bottom-left-radius: 8px; }
.corner.br { bottom: 14px; right: 14px; border-width: 0 3.5px 3.5px 0; border-bottom-right-radius: 8px; }

.scan-laser {
  position: absolute; z-index: 3; left: 22px; right: 22px; height: 2.5px;
  background: var(--active-color); box-shadow: 0 0 12px var(--active-color); border-radius: 99px;
  opacity: 0; pointer-events: none;
}
.scanner-card.is-live .scan-laser { opacity: 1; animation: laserScan 2s ease-in-out infinite; }
@keyframes laserScan {
  0%, 100% { top: 26px; }
  50% { top: 202px; }
}

.scan-banner {
  display: none; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 11px; border-radius: 10px; background: #dcfce7; color: #15803d;
  border: 1px solid #86efac; font-size: 12px; font-weight: 800;
}
.scan-banner.show { display: flex; }
.scan-banner.error { background: #fee2e2; color: #b91c1c; border-color: #fca5a5; }

/* Manual Entry */
.emp-preview-card {
  display: none; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 10px; border-radius: 10px; background: var(--card); border: 1px solid var(--line);
}
.emp-preview-card.show { display: flex; }
.emp-preview-card.error { border-color: #fca5a5; background: #fef2f2; color: #b91c1c; }
.noqr-box {
  display: flex; flex-direction: column; gap: 7px; padding: 9px;
  background: var(--soft); border: 1px solid var(--line); border-radius: 12px;
}
.manual-input-wrap { position: relative; display: flex; align-items: center; }
.field {
  width: 100%; padding: 9px 34px 9px 11px; border-radius: 9px; border: 1px solid var(--line);
  background: var(--card); color: var(--ink); font-size: 12.5px; font-weight: 600; outline: none;
}
.field:focus { border-color: var(--primary); }
.manual-clear {
  position: absolute; right: 6px; width: 24px; height: 24px; border-radius: 7px; border: none;
  background: var(--pill); color: var(--muted); font-size: 15px; font-weight: 800;
  display: none; align-items: center; justify-content: center; cursor: pointer;
}
.manual-clear.show { display: inline-flex; }
.manual-meta { display: grid; grid-template-columns: 1.25fr 1fr 0.9fr; gap: 6px; }
.meta-select, .meta-input {
  width: 100%; height: 34px; padding: 0 6px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--card); color: var(--ink); font-size: 11px; font-weight: 700; outline: none;
}
.date-wrap {
  position: relative; display: flex; align-items: center; justify-content: center;
  height: 34px; border-radius: 8px; border: 1px solid var(--line); background: var(--card);
}
.date-wrap input[type="date"] {
  position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer;
}
.date-display {
  font-size: 11px; font-weight: 700; color: var(--ink); text-align: center;
  display: flex; align-items: center; justify-content: center; width: 100%; height: 100%;
  font-variant-numeric: tabular-nums;
}
.time-input-center {
  text-align: center !important;
  display: flex; align-items: center; justify-content: center;
  font-variant-numeric: tabular-nums;
}

.btn-primary {
  width: 100%; padding: 11px 14px; border-radius: 12px; border: none;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
  color: #ffffff; font-size: 13px; font-weight: 800; letter-spacing: 0.01em;
  cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.28);
}
.manual-mark-bottom { display: none; margin-bottom: 8px; }
.manual-mark-bottom.show { display: flex; }

.feed-del {
  width: 26px; height: 26px; border-radius: 7px; border: none;
  background: transparent; color: var(--muted); font-size: 17px; font-weight: 700; line-height: 1;
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}

/* Settings Drawer */
.drawer-overlay { position: fixed; inset: 0; z-index: 420; display: none; pointer-events: none; }
.drawer-overlay.open { display: block; pointer-events: auto; }
.drawer-backdrop { position: absolute; inset: 0; background: rgba(15, 23, 42, 0.45); backdrop-filter: blur(2px); }
.drawer-panel {
  position: absolute; top: 0; right: 0; bottom: 0; width: 280px; max-width: 85vw;
  background: var(--surface); border-left: 1px solid var(--line); padding: 16px 14px;
  display: flex; flex-direction: column; gap: 14px; box-shadow: -12px 0 30px rgba(15, 23, 42, 0.18);
}
.drawer-head { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); padding-bottom: 10px; }
.drawer-head h3 { font-size: 15px; font-weight: 800; }
.m-close {
  width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--card); color: var(--ink); font-size: 18px; line-height: 1; cursor: pointer;
}
.s-size-bar {
  display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 11px;
  background: var(--soft); border: 1px solid var(--line);
}
.s-size-actions { display: flex; align-items: center; gap: 6px; }
.s-btn {
  width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--card); color: var(--ink); font-size: 16px; font-weight: 800; cursor: pointer;
}
.s-pct { flex: 1; text-align: center; font-size: 12.5px; font-weight: 800; font-variant-numeric: tabular-nums; }
.s-reset {
  padding: 6px 10px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--card); color: var(--ink); font-size: 11px; font-weight: 800; cursor: pointer;
}
.drawer-note { font-size: 11.5px; color: var(--muted); line-height: 1.5; }

/* Bottom Dock & Vertically/Horizontally Centered Footer */
.bottom-dock {
  flex-shrink: 0;
  width: 100%;
  background: var(--surface);
  border-top: 1px solid var(--line);
  padding: 6px 12px env(safe-area-inset-bottom, 0px);
  display: flex;
  flex-direction: column;
  align-items: center;
}
.bottom-tabs {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
  background: var(--soft);
  padding: 4px;
  border-radius: 14px;
  border: 1px solid var(--line);
}
.tab-btn {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  padding: 6px 4px; border-radius: 10px; border: none; background: transparent; color: var(--muted);
  font-size: 9.5px; font-weight: 700; cursor: pointer;
}
.tab-btn svg { width: 17px; height: 17px; flex-shrink: 0; }
.tab-btn.active { background: var(--card); color: var(--primary); box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08); }
.sticky-footer {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px 0;
  margin: 0;
  text-align: center;
  font-size: 9.5px;
  font-weight: 600;
  color: var(--muted);
  line-height: 1;
}
.sticky-footer .heart { color: #e11d48; display: inline-flex; align-items: center; line-height: 1; vertical-align: middle; }

/* Toast & Confirm Modal */
.toast {
  position: fixed; left: 50%; bottom: calc(88px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%) translateY(14px);
  z-index: 400; background: #0f172a; color: #f8fafc; padding: 8px 14px; border-radius: 999px;
  font-size: 12px; font-weight: 700; opacity: 0; pointer-events: none; transition: all 0.2s ease;
  max-width: 90vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

.confirm-overlay { position: fixed; inset: 0; z-index: 450; display: none; align-items: center; justify-content: center; padding: 16px; pointer-events: none; }
.confirm-overlay.open { display: flex; pointer-events: auto; }
.confirm-backdrop { position: absolute; inset: 0; background: rgba(15, 23, 42, 0.48); }
.confirm-card {
  position: relative; z-index: 1; width: 100%; max-width: 320px;
  background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px;
  box-shadow: 0 18px 40px rgba(15, 23, 42, 0.22); display: flex; flex-direction: column; gap: 10px;
}
.confirm-title { font-size: 15px; font-weight: 800; color: var(--ink); }
.confirm-msg { font-size: 12.5px; color: var(--muted); line-height: 1.45; font-weight: 500; }
.confirm-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; }
.btn-cancel { padding: 9px 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--soft); color: var(--ink); font-size: 12.5px; font-weight: 700; cursor: pointer; }
.btn-danger { padding: 9px 12px; border-radius: 9px; border: none; background: #dc2626; color: #ffffff; font-size: 12.5px; font-weight: 700; cursor: pointer; }
</style>
</head>
<body>
<div class="app-shell">
  <header class="top-bar">
    <div class="brand">
      <div class="logo">
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="tresconGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#2563EB"/>
              <stop offset="100%" stop-color="#1E3A8A"/>
            </linearGradient>
            <linearGradient id="roofGlow" x1="12" y1="18" x2="52" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FFFFFF"/>
              <stop offset="100%" stop-color="#DBEAFE"/>
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#tresconGrad)"/>
          <rect x="2" y="2" width="60" height="60" rx="14" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="1.5"/>
          <path d="M13 48V22L24 29V22L35 29V22L46 29V16H51V48H13Z" fill="url(#roofGlow)"/>
          <rect x="19" y="34" width="9" height="9" rx="2" fill="#1D4ED8"/>
          <rect x="21.5" y="36.5" width="4" height="4" rx="0.8" fill="#93C5FD"/>
          <rect x="33" y="34" width="9" height="9" rx="2" fill="#1D4ED8"/>
          <rect x="35.5" y="36.5" width="4" height="4" rx="0.8" fill="#93C5FD"/>
          <rect x="13" y="48" width="38" height="3" rx="1.5" fill="#60A5FA"/>
        </svg>
      </div>
      <div class="brand-text">
        <h1>Trescon Enterprises</h1>
        <div class="brand-tag">QR Attendance System</div>
      </div>
    </div>
    <div class="header-right">
      <span class="net-dot-wrap" id="netDotWrap" title="Online"><span class="live-dot"></span></span>
      <button type="button" class="icon-btn" id="syncBtn" aria-label="Cloud Sync" title="Cloud Sync">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
          <path d="M3 3v5h5"/>
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>
          <path d="M16 16h5v5"/>
        </svg>
      </button>
      <button type="button" class="icon-btn" id="themeBtn" aria-label="Toggle Dark/Light Mode" title="Toggle Theme">
        <svg id="themeIcon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      </button>
      <button type="button" class="menu-btn" id="menuBtn" aria-label="Open menu">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round">
          <line x1="3" y1="6" x2="21" y2="6"></line>
          <line x1="3" y1="12" x2="21" y2="12"></line>
          <line x1="3" y1="18" x2="21" y2="18"></line>
        </svg>
      </button>
    </div>
  </header>

  <div class="pages-wrap">
    <!-- HOME PAGE -->
    <main class="page active" id="pageHome">
      <div class="kpi-row-3">
        <button type="button" class="kpi-simple active" data-kpi="all">
          <span class="k-title">Total Staff</span>
          <strong class="k-val" id="cAll">0</strong>
          <span class="k-sub">All active</span>
        </button>
        <button type="button" class="kpi-simple" data-kpi="salary">
          <span class="k-title">Salary Staff</span>
          <strong class="k-val" id="cSalary">0</strong>
          <span class="k-sub">Monthly pay</span>
        </button>
        <button type="button" class="kpi-simple" data-kpi="daily">
          <span class="k-title">Daily Wager</span>
          <strong class="k-val" id="cDaily">0</strong>
          <span class="k-sub">Per day pay</span>
        </button>
      </div>

      <div class="kpi-row-3">
        <div class="kpi-split-card" data-kpi="working">
          <div class="kpi-split-head" data-filter="working:all">
            <span class="k-title">Clock In</span>
            <strong class="k-val" id="cWorking">0</strong>
          </div>
          <div class="split-grid">
            <button type="button" class="split-btn" data-filter="working:salary"><span>Salary</span><strong id="cWorkS">0</strong></button>
            <button type="button" class="split-btn" data-filter="working:daily"><span>Daily</span><strong id="cWorkD">0</strong></button>
          </div>
        </div>

        <div class="kpi-split-card" data-kpi="out">
          <div class="kpi-split-head" data-filter="out:all">
            <span class="k-title">Clock Out</span>
            <strong class="k-val" id="cOut">0</strong>
          </div>
          <div class="split-grid">
            <button type="button" class="split-btn" data-filter="out:salary"><span>Salary</span><strong id="cOutS">0</strong></button>
            <button type="button" class="split-btn" data-filter="out:daily"><span>Daily</span><strong id="cOutD">0</strong></button>
          </div>
        </div>

        <div class="kpi-split-card" data-kpi="absent">
          <div class="kpi-split-head" data-filter="absent:all">
            <span class="k-title">Absent</span>
            <strong class="k-val" id="cAbsent">0</strong>
          </div>
          <div class="split-grid">
            <button type="button" class="split-btn" data-filter="absent:salary"><span>Salary</span><strong id="cAbsS">0</strong></button>
            <button type="button" class="split-btn" data-filter="absent:daily"><span>Daily</span><strong id="cAbsD">0</strong></button>
          </div>
        </div>
      </div>

      <div class="break-bar" id="breakBar">
        <button type="button" class="break-summary" data-filter="break:all">
          <span class="break-badge-num" id="cBreak">0</span>
          <span class="break-summary-text">
            <span class="break-summary-title">Lunch Break</span>
            <span class="break-summary-sub">Today total</span>
          </span>
        </button>
        <div class="break-seg">
          <button type="button" class="break-seg-btn on" data-filter="break:on">
            <span>On Break:</span>
            <strong id="cBrkOn">0</strong>
          </button>
          <button type="button" class="break-seg-btn ret" data-filter="break:ret">
            <span>Returned:</span>
            <strong id="cBrkRet">0</strong>
          </button>
        </div>
      </div>

      <section class="panel panel-grow">
        <div class="panel-head"><h2 id="listTitle">All Employees</h2><span class="date-pill" id="listCount">0</span></div>
        <div class="search-box">
          <input class="search-input" id="empSearch" type="search" placeholder="Search ID, name, or department...">
          <button type="button" class="search-clear" id="empSearchClear" aria-label="Clear search">&times;</button>
        </div>
        <div class="table-card-wrap">
          <div class="table-head-fixed">
            <table class="excel-table">
              <thead>
                <tr>
                  <th style="width:22%;text-align:center;">ID</th>
                  <th style="width:36%;">Employee</th>
                  <th style="width:22%;">Action</th>
                  <th style="width:20%;">Time</th>
                </tr>
              </thead>
            </table>
          </div>
          <div class="table-body-scroll">
            <table class="excel-table">
              <colgroup>
                <col style="width:22%;">
                <col style="width:36%;">
                <col style="width:22%;">
                <col style="width:20%;">
              </colgroup>
              <tbody id="empTableBody"></tbody>
            </table>
          </div>
        </div>
      </section>
    </main>

    <!-- ATTENDANCE PAGE -->
    <main class="page" id="pageAttendance">
      <section class="panel" style="flex:1; display:flex; flex-direction:column; gap:9px;">
        <div class="panel-head"><h2>Mark Attendance</h2><span class="date-pill" id="todayDatePill">--</span></div>

        <div class="mode-switch" role="tablist">
          <button type="button" class="mode-tab active" data-mode="scan">QR Scanner</button>
          <button type="button" class="mode-tab" data-mode="manual">Manual Entry</button>
        </div>

        <div class="scan-banner" id="scanBanner"><span id="bannerText"></span><span id="bannerTime"></span></div>

        <div class="mode-viewport" id="modeViewport">
          <div class="mode-track" id="modeTrack">
            <!-- QR SCANNER PANE -->
            <div class="mode-pane active" id="paneScan">
              <div class="scanner-card" id="scannerCard">
                <div class="cam-top-row">
                  <span class="cam-status-badge">
                    <span class="cam-status-dot"></span>
                    <span id="camText">Camera Ready (Standby)</span>
                  </span>
                  <button type="button" class="btn-stop-cam" id="stopBtn">Close</button>
                </div>
                <div class="scanner-viewport">
                  <div id="qr-reader"></div>
                  <div class="corner tl"></div>
                  <div class="corner tr"></div>
                  <div class="corner bl"></div>
                  <div class="corner br"></div>
                  <div class="scan-laser"></div>
                  <div class="standby-ui">
                    <div class="standby-icon">
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                        <circle cx="12" cy="13" r="4"/>
                      </svg>
                    </div>
                    <div class="standby-title">Camera is Standby</div>
                    <div class="standby-sub">Tap any action button below to turn the scanner ON</div>
                  </div>
                </div>
              </div>
              <p style="font-size:11px;color:var(--muted);text-align:center;padding:2px 4px;">Tap any action button below to turn the QR scanner <b>ON</b> or <b>OFF</b>.</p>
            </div>

            <!-- MANUAL ENTRY PANE -->
            <div class="mode-pane" id="paneManual">
              <div class="noqr-box">
                <div class="emp-preview-card" id="empPreviewCard"></div>
                <div class="manual-meta" id="manualMeta">
                  <select class="meta-select" id="manualActionSelect">
                    <option value="Clock In">Clock In</option>
                    <option value="Clock Out">Clock Out</option>
                    <option value="Break">Break</option>
                    <option value="Break Out">Break Out</option>
                    <option value="Gate Out (FW)">Gate Out (FW)</option>
                    <option value="Gate Out (PW)">Gate Out (PW)</option>
                    <option value="Gate In">Gate In</option>
                  </select>
                  <div class="date-wrap">
                    <span class="date-display" id="manualDateDisplay">--</span>
                    <input type="date" id="manualDate">
                  </div>
                  <input type="time" class="meta-input time-input-center" id="manualTime">
                </div>
                <div class="manual-input-wrap">
                  <input class="field" id="manualId" type="text" inputmode="decimal" placeholder="Enter ID(s) e.g. 1, 2, 5">
                  <button type="button" class="manual-clear" id="manualClearBtn" aria-label="Clear ID">&times;</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div style="margin-top:auto;">
          <button type="button" class="btn-primary manual-mark-bottom" id="manualMarkBtn">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Mark Attendance</span>
          </button>

          <div class="gate-out-sub" id="gateOutSub" aria-disabled="true">
            <button type="button" class="gate-sub-btn" data-reason="Factory Work" disabled>Factory Work</button>
            <button type="button" class="gate-sub-btn" data-reason="Personal Work" disabled>Personal Work</button>
          </div>

          <div class="action-grid" id="actions" style="margin-bottom:0;">
            <button type="button" class="act-card in active" data-action="Clock In"><span class="act-title">Clock In</span><strong class="act-count" id="qClockIn">0</strong><span class="act-sub">Tap to scan</span></button>
            <button type="button" class="act-card out" data-action="Clock Out"><span class="act-title">Clock Out</span><strong class="act-count" id="qClockOut">0</strong><span class="act-sub">Shift end</span></button>
            <button type="button" class="act-card brk" data-action="Break"><span class="act-title">Break</span><strong class="act-count" id="qBreak">0</strong><span class="act-sub">Tea / Lunch</span></button>
            <button type="button" class="act-card brko" data-action="Break Out"><span class="act-title">Break Out</span><strong class="act-count" id="qBreakOut">0</strong><span class="act-sub">Return</span></button>
            <button type="button" class="act-card gout" data-action="Gate Out"><span class="act-title">Gate Out</span><strong class="act-count" id="qGateOut">0</strong><span class="act-sub">Exit pass</span></button>
            <button type="button" class="act-card gin" data-action="Gate In"><span class="act-title">Gate In</span><strong class="act-count" id="qGateIn">0</strong><span class="act-sub">Re-entry</span></button>
          </div>
        </div>
      </section>
    </main>

    <!-- HISTORY PAGE -->
    <main class="page" id="pageHistory">
      <section class="panel panel-grow">
        <div class="panel-head"><h2>Daily Punches</h2><span class="date-pill" id="punchCount">0</span></div>
        <div class="search-box">
          <input class="search-input" id="punchSearch" type="search" placeholder="Search punches by ID, name, dept, or action...">
          <button type="button" class="search-clear" id="punchSearchClear" aria-label="Clear punch search">&times;</button>
        </div>
        <div class="table-card-wrap">
          <div class="table-head-fixed">
            <table class="excel-table">
              <thead>
                <tr>
                  <th style="width:40%;">Employee</th>
                  <th style="width:26%;">Action</th>
                  <th style="width:20%;">Time</th>
                  <th style="width:14%;text-align:center;">Del</th>
                </tr>
              </thead>
            </table>
          </div>
          <div class="table-body-scroll auto-hide-scroll" id="punchTableScroll">
            <table class="excel-table">
              <colgroup>
                <col style="width:40%;">
                <col style="width:26%;">
                <col style="width:20%;">
                <col style="width:14%;">
              </colgroup>
              <tbody id="feedTableBody"></tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  </div>

  <nav class="bottom-dock" aria-label="Primary Navigation">
    <div class="bottom-tabs">
      <button type="button" class="tab-btn active" data-page="pageHome" aria-label="Home">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>
        <span>Home</span>
      </button>
      <button type="button" class="tab-btn" data-page="pageAttendance" aria-label="Attendance">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM18 14h3"/></svg>
        <span>Attendance</span>
      </button>
      <button type="button" class="tab-btn" data-page="pageHistory" aria-label="History">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>
        <span>History</span>
      </button>
    </div>
    <footer class="sticky-footer">Created with <span class="heart">&hearts;</span> by Qasim Abdulhaq Khan</footer>
  </nav>
</div>

<!-- Settings Drawer -->
<div class="drawer-overlay" id="drawer">
  <div class="drawer-backdrop" id="drawerBg"></div>
  <aside class="drawer-panel">
    <div class="drawer-head">
      <h3>Settings</h3>
      <button type="button" class="m-close" id="drawerClose">&times;</button>
    </div>
    <div class="s-size-bar">
      <span style="font-size:12.5px;font-weight:700;">App Size</span>
      <div class="s-size-actions">
        <button type="button" class="s-btn" id="sizeMinus" aria-label="Decrease app size">&minus;</button>
        <span class="s-pct" id="sizePercent">100%</span>
        <button type="button" class="s-btn" id="sizePlus" aria-label="Increase app size">+</button>
        <button type="button" class="s-reset" id="sizeReset">Reset</button>
      </div>
    </div>
    <button type="button" class="btn-primary" id="hardRefreshBtn" style="padding:10px 12px;font-size:12px;">Hard Refresh &amp; Clear Cache</button>
    <p class="drawer-note">Synced with Google Sheets. Offline punches are queued safely and uploaded automatically when online.</p>
  </aside>
</div>

<div class="toast" id="toast" role="status" aria-live="polite"></div>

<!-- Delete Confirmation Modal -->
<div class="confirm-overlay" id="confirmModal" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
  <div class="confirm-backdrop" id="confirmBackdrop"></div>
  <div class="confirm-card">
    <h3 class="confirm-title" id="confirmTitle">Delete Punch Entry?</h3>
    <p class="confirm-msg" id="confirmMsg">Are you sure you want to delete this attendance punch?</p>
    <div class="confirm-actions">
      <button type="button" class="btn-cancel" id="confirmCancel">Cancel</button>
      <button type="button" class="btn-danger" id="confirmDelete">Delete</button>
    </div>
  </div>
</div>

<script src="./mobile.js"></script>
</body>
</html>
