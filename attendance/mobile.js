/* =========================================================================
   TRESCON ENTERPRISES — QR ATTENDANCE APP (mobile.js)
   - Google Sheets sync (Employees, Attendance, date-wise TIMING)
   - Offline queue with auto-retry on reconnect
   - Always-visible Standby Camera UI + Gate Out toggle behavior
   - Clock Out last-action fix
   - Dynamic --app-vh sync to prevent Hard Refresh viewport cut-off
   ========================================================================= */

const CONFIG = {
  API_URL: localStorage.getItem('trescon_api_url') || '',
  STORAGE_KEY: 'trescon_qr_mobile_state_v1',
  QUEUE_KEY: 'trescon_qr_offline_queue_v1',
  SHIFT: {
    CLOCK_IN_HHMM: '09:00',
    BREAK_HHMM: '13:00',
    BREAK_OUT_HHMM: '14:00',
    CLOCK_OUT_HHMM: '18:00'
  }
};

const ACTION_COLORS = {
  'Clock In': '#16a34a',
  'Clock Out': '#2563eb',
  'Break': '#d97706',
  'Break Out': '#7c3aed',
  'Gate Out': '#e11d48',
  'Gate Out (Factory Work)': '#16a34a',
  'Gate Out (Personal Work)': '#dc2626',
  'Gate In': '#0d9488'
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* -------------------- STATE -------------------- */
let employees = [];
let attendance = [];
let timingRows = [];
let offlineQueue = [];

let activeFilter = 'all';
let activeAction = 'Clock In';
let gateOutReason = ''; // Empty by default; user must select Factory Work or Personal Work
let uiScale = 1.00;

let scanner = null;
let scannerOpen = false;
let scannerAction = null;
let lastScanCode = null;
let lastScanAt = 0;

let pendingDeleteRecord = null;
let toastTimer = null;
let audioCtx = null;

/* -------------------- VIEWPORT HEIGHT SYNC -------------------- */
function syncAppViewportHeight() {
  const vh = (window.visualViewport && window.visualViewport.height)
    ? window.visualViewport.height
    : window.innerHeight;
  if (vh > 200) {
    document.documentElement.style.setProperty('--app-vh', `${vh}px`);
  }
}

window.addEventListener('resize', syncAppViewportHeight, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(syncAppViewportHeight, 120), { passive: true });
window.addEventListener('pageshow', () => setTimeout(syncAppViewportHeight, 60), { passive: true });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncAppViewportHeight, { passive: true });
}
syncAppViewportHeight();

/* -------------------- HELPERS -------------------- */
function normalizeId(val) {
  const s = String(val || '').trim().toUpperCase();
  if (!s) return '';
  if (/^\d+$/.test(s)) return 'EMP-' + s.padStart(3, '0');
  if (/^EMP-?\d+$/.test(s)) return 'EMP-' + s.replace(/^EMP-?/, '').padStart(3, '0');
  return s;
}

function getTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateKeyFromIso(iso) {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const mi = parseInt(parts[1], 10) - 1;
  return `${parts[2].padStart(2, '0')}-${MONTHS_SHORT[mi] || 'Jan'}-${parts[0]}`;
}

function formatTodayDisplay() {
  return formatDateKeyFromIso(getTodayIso()).replace(/-/g, ' ');
}

function normalizeDateKey(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})$/);
  if (m) {
    return `${m[1].padStart(2, '0')}-${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}-${m[3]}`;
  }
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) {
    const mi = parseInt(iso[2], 10) - 1;
    if (mi >= 0 && mi < 12) return `${iso[3].padStart(2, '0')}-${MONTHS_SHORT[mi]}-${iso[1]}`;
  }
  return s;
}

function getNowTime24() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatTime24To12(t24) {
  if (!t24) return nowTime12();
  const [hStr, mStr] = t24.split(':');
  let h = parseInt(hStr, 10);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${mStr} ${ap}`;
}

function nowTime12() {
  const d = new Date();
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${m} ${ap}`;
}

function to24HHMM(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!m) return '';
  let hh = parseInt(m[1], 10);
  const mm = m[2];
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && hh !== 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  return `${String(hh).padStart(2, '0')}:${mm}`;
}

function parseTimeToMinutes(timeStr) {
  const t24 = to24HHMM(timeStr);
  if (!t24) return -1;
  const [hh, mm] = t24.split(':').map(Number);
  return hh * 60 + mm;
}

function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

function showBanner(text, time, isError = false) {
  const b = document.getElementById('scanBanner');
  if (!b) return;
  b.classList.toggle('error', isError);
  const bt = document.getElementById('bannerText');
  const tm = document.getElementById('bannerTime');
  if (bt) bt.textContent = text;
  if (tm) tm.textContent = time || '';
  b.classList.add('show');
  setTimeout(() => b.classList.remove('show'), 2600);
}

function playBeep(type = 'success') {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const tone = (freq, start, dur, vol = 0.14) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.linearRampToValueAtTime(vol, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };
    if (type === 'scan') tone(1040, 0, 0.08, 0.15);
    else if (type === 'success') { tone(740, 0, 0.07, 0.13); tone(988, 0.08, 0.11, 0.13); }
    else if (type === 'error') { tone(260, 0, 0.11, 0.15); tone(210, 0.12, 0.14, 0.13); }
  } catch (_) {}
}

/* -------------------- LOCAL STORAGE -------------------- */
function saveState() {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify({
      employees,
      attendance,
      timingRows,
      dark: document.documentElement.classList.contains('dark'),
      uiScale
    }));
    localStorage.setItem(CONFIG.QUEUE_KEY, JSON.stringify(offlineQueue));
  } catch (_) {}
}

function loadState() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p.employees)) employees = p.employees;
      if (Array.isArray(p.attendance)) attendance = p.attendance;
      if (Array.isArray(p.timingRows)) timingRows = p.timingRows;
      if (typeof p.dark === 'boolean') document.documentElement.classList.toggle('dark', p.dark);
      if (typeof p.uiScale === 'number') uiScale = Math.min(1.30, Math.max(0.85, p.uiScale));
    }
    const qRaw = localStorage.getItem(CONFIG.QUEUE_KEY);
    if (qRaw) offlineQueue = JSON.parse(qRaw) || [];
  } catch (_) {}
  applyTodayTiming();
  syncThemeIcon();
}

/* -------------------- DATE-WISE TIMING SHEET -------------------- */
function applyTodayTiming() {
  const todayKey = formatDateKeyFromIso(getTodayIso());
  const row = timingRows.find(t => normalizeDateKey(t.date) === todayKey);
  if (!row) return;
  if (row.clockIn) CONFIG.SHIFT.CLOCK_IN_HHMM = to24HHMM(row.clockIn) || CONFIG.SHIFT.CLOCK_IN_HHMM;
  if (row.break) CONFIG.SHIFT.BREAK_HHMM = to24HHMM(row.break) || CONFIG.SHIFT.BREAK_HHMM;
  if (row.breakOut) CONFIG.SHIFT.BREAK_OUT_HHMM = to24HHMM(row.breakOut) || CONFIG.SHIFT.BREAK_OUT_HHMM;
  if (row.clockOut) CONFIG.SHIFT.CLOCK_OUT_HHMM = to24HHMM(row.clockOut) || CONFIG.SHIFT.CLOCK_OUT_HHMM;
}

/* -------------------- NETWORK & GOOGLE SHEETS SYNC -------------------- */
function updateNetworkStatus(syncing = false) {
  const wrap = document.getElementById('netDotWrap');
  if (!wrap) return;
  wrap.classList.toggle('offline', !navigator.onLine);
  wrap.classList.toggle('syncing', syncing);
  wrap.title = !navigator.onLine ? 'Offline' : (syncing ? 'Syncing...' : 'Online');
}

async function fetchSheetData(showToastMsg = false) {
  if (!CONFIG.API_URL || !navigator.onLine) {
    renderAll();
    return;
  }
  updateNetworkStatus(true);
  const syncBtn = document.getElementById('syncBtn');
  syncBtn?.classList.add('spinning');
  try {
    const todayKey = formatDateKeyFromIso(getTodayIso());
    const url = `${CONFIG.API_URL}${CONFIG.API_URL.includes('?') ? '&' : '?'}date=${encodeURIComponent(todayKey)}&_t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json();
    if (data && data.status === 'ok') {
      if (Array.isArray(data.employees)) employees = data.employees;
      if (Array.isArray(data.attendance)) attendance = data.attendance;
      if (Array.isArray(data.timing)) timingRows = data.timing;
      applyTodayTiming();
      saveState();
      renderAll();
      if (showToastMsg) showToast('Synced with Google Sheets');
    }
  } catch (_) {
    if (showToastMsg) showToast('Sync failed — using cached data');
  } finally {
    syncBtn?.classList.remove('spinning');
    updateNetworkStatus(false);
  }
}

async function flushOfflineQueue() {
  if (!CONFIG.API_URL || !navigator.onLine || !offlineQueue.length) return;
  const batch = offlineQueue.slice();
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ records: batch })
    });
    const data = await res.json();
    if (data && (data.status === 'saved' || data.status === 'ok')) {
      offlineQueue = offlineQueue.filter(q => !batch.includes(q));
      saveState();
      fetchSheetData(false);
    }
  } catch (_) {}
}

window.addEventListener('online', () => { updateNetworkStatus(); flushOfflineQueue(); fetchSheetData(false); });
window.addEventListener('offline', () => updateNetworkStatus());

/* -------------------- COMPUTE DAY STATE (LAST-ACTION CLOCK OUT FIX) -------------------- */
function getEmployeeDayStates() {
  const todayKey = formatDateKeyFromIso(getTodayIso());
  const allPunches = [
    ...attendance.filter(r => normalizeDateKey(r.date) === todayKey).map(r => ({ ...r, queued: false })),
    ...offlineQueue.filter(r => normalizeDateKey(r.date) === todayKey).map(r => ({ ...r, queued: true }))
  ];

  const stateMap = {};
  employees.forEach(e => {
    const id = normalizeId(e.id);
    stateMap[id] = {
      id,
      name: e.name,
      dept: e.dept || 'General',
      type: String(e.slDw || 'Salary').toLowerCase().includes('daily') ? 'daily' : 'salary',
      status: 'absent',
      breakState: null,
      lastAction: '',
      lastTime: '--',
      lastMinutes: -1,
      exitReason: '-'
    };
  });

  // Sort chronologically so last action always wins (fixes Auto Clock-Out bug)
  allPunches.sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time));

  allPunches.forEach(p => {
    const id = normalizeId(p.id || p.empId);
    const st = stateMap[id];
    if (!st) return;

    const act = String(p.action || '').trim().toLowerCase();
    st.lastAction = p.action;
    st.lastTime = p.time || '--';
    st.lastMinutes = parseTimeToMinutes(p.time);
    st.exitReason = p.exitReason || p.reason || '-';

    if (act === 'clock in') {
      st.status = 'working';
      st.breakState = null;
    } else if (act === 'clock out') {
      st.status = 'out';
      st.breakState = null;
    } else if (act === 'break') {
      st.status = 'break';
      st.breakState = 'on';
    } else if (act === 'break out') {
      st.status = 'break';
      st.breakState = 'ret';
    } else if (act === 'gate out') {
      st.status = 'working';
    } else if (act === 'gate in') {
      st.status = 'working';
    }
  });

  return { states: Object.values(stateMap), todayPunches: allPunches };
}

/* -------------------- RENDERING -------------------- */
const FILTER_TITLES = {
  'all': 'All Employees', 'salary': 'Salary Staff', 'daily': 'Daily Wager',
  'working:all': 'Clock In (All)', 'working:salary': 'Clock In — Salary', 'working:daily': 'Clock In — Daily Wager',
  'out:all': 'Clock Out (All)', 'out:salary': 'Clock Out — Salary', 'out:daily': 'Clock Out — Daily Wager',
  'absent:all': 'Absent (All)', 'absent:salary': 'Absent — Salary', 'absent:daily': 'Absent — Daily Wager',
  'break:all': 'Lunch Break (All)', 'break:on': 'On Break', 'break:ret': 'Break Returned'
};

function getActionBadge(action, exitReason) {
  const a = String(action || '').toLowerCase();
  if (a === 'clock in') return { cls: 'working', label: 'Clock In' };
  if (a === 'clock out') return { cls: 'out', label: 'Clock Out' };
  if (a === 'break') return { cls: 'break', label: 'Break' };
  if (a === 'break out') return { cls: 'return', label: 'Break Out' };
  if (a === 'gate out') return { cls: 'gateout', label: 'Gate Out', sub: exitReason && exitReason !== '-' ? exitReason : '' };
  if (a === 'gate in') return { cls: 'gatein', label: 'Gate In' };
  return { cls: 'absent', label: 'Absent' };
}

function renderAll() {
  const { states, todayPunches } = getEmployeeDayStates();

  // Counts
  const salary = states.filter(e => e.type === 'salary');
  const daily = states.filter(e => e.type === 'daily');
  const working = states.filter(e => e.status === 'working' || e.status === 'break');
  const out = states.filter(e => e.status === 'out');
  const absent = states.filter(e => e.status === 'absent');
  const brkAll = states.filter(e => e.status === 'break');
  const brkOn = brkAll.filter(e => e.breakState === 'on');
  const brkRet = brkAll.filter(e => e.breakState === 'ret');

  const counts = {
    cAll: states.length,
    cSalary: salary.length,
    cDaily: daily.length,
    cWorking: working.length,
    cWorkS: working.filter(e => e.type === 'salary').length,
    cWorkD: working.filter(e => e.type === 'daily').length,
    cOut: out.length,
    cOutS: out.filter(e => e.type === 'salary').length,
    cOutD: out.filter(e => e.type === 'daily').length,
    cAbsent: absent.length,
    cAbsS: absent.filter(e => e.type === 'salary').length,
    cAbsD: absent.filter(e => e.type === 'daily').length,
    cBreak: brkAll.length,
    cBrkOn: brkOn.length,
    cBrkRet: brkRet.length,
    qClockIn: todayPunches.filter(p => String(p.action).toLowerCase() === 'clock in').length,
    qClockOut: todayPunches.filter(p => String(p.action).toLowerCase() === 'clock out').length,
    qBreak: todayPunches.filter(p => String(p.action).toLowerCase() === 'break').length,
    qBreakOut: todayPunches.filter(p => String(p.action).toLowerCase() === 'break out').length,
    qGateOut: todayPunches.filter(p => String(p.action).toLowerCase() === 'gate out').length,
    qGateIn: todayPunches.filter(p => String(p.action).toLowerCase() === 'gate in').length
  };
  Object.entries(counts).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  });

  // Home Employee Table
  const q = (document.getElementById('empSearch')?.value || '').trim().toLowerCase();
  let list = states.slice();
  if (activeFilter === 'salary') list = list.filter(e => e.type === 'salary');
  else if (activeFilter === 'daily') list = list.filter(e => e.type === 'daily');
  else if (activeFilter === 'working:all') list = list.filter(e => e.status === 'working' || e.status === 'break');
  else if (activeFilter === 'working:salary') list = list.filter(e => (e.status === 'working' || e.status === 'break') && e.type === 'salary');
  else if (activeFilter === 'working:daily') list = list.filter(e => (e.status === 'working' || e.status === 'break') && e.type === 'daily');
  else if (activeFilter === 'out:all') list = list.filter(e => e.status === 'out');
  else if (activeFilter === 'out:salary') list = list.filter(e => e.status === 'out' && e.type === 'salary');
  else if (activeFilter === 'out:daily') list = list.filter(e => e.status === 'out' && e.type === 'daily');
  else if (activeFilter === 'absent:all') list = list.filter(e => e.status === 'absent');
  else if (activeFilter === 'absent:salary') list = list.filter(e => e.status === 'absent' && e.type === 'salary');
  else if (activeFilter === 'absent:daily') list = list.filter(e => e.status === 'absent' && e.type === 'daily');
  else if (activeFilter === 'break:all') list = list.filter(e => e.status === 'break');
  else if (activeFilter === 'break:on') list = list.filter(e => e.status === 'break' && e.breakState === 'on');
  else if (activeFilter === 'break:ret') list = list.filter(e => e.status === 'break' && e.breakState === 'ret');

  if (q) list = list.filter(e => e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q) || e.dept.toLowerCase().includes(q));
  list.sort((a, b) => a.id.localeCompare(b.id));

  const titleEl = document.getElementById('listTitle');
  const countEl = document.getElementById('listCount');
  if (titleEl) titleEl.textContent = FILTER_TITLES[activeFilter] || 'All Employees';
  if (countEl) countEl.textContent = list.length;

  const empBody = document.getElementById('empTableBody');
  if (empBody) {
    if (!list.length) {
      empBody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px;">No matching employees</td></tr>';
    } else {
      empBody.innerHTML = list.map(e => {
        const b = getActionBadge(e.lastAction, e.exitReason);
        return `<tr>
          <td style="text-align:center;"><span class="emp-id-pill">${e.id}</span></td>
          <td><div class="t-emp-name">${e.name}</div><div class="t-emp-sub">${e.dept}</div></td>
          <td><span class="badge ${b.cls}"><span class="badge-dot"></span>${b.label}</span>${b.sub ? `<div class="gate-reason-sub">${b.sub}</div>` : ''}</td>
          <td style="font-variant-numeric:tabular-nums;color:var(--muted);font-weight:600;white-space:nowrap;">${e.lastTime}</td>
        </tr>`;
      }).join('');
    }
  }

  // History Daily Punches Table
  const pq = (document.getElementById('punchSearch')?.value || '').trim().toLowerCase();
  const sortedPunches = todayPunches.slice().sort((a, b) => parseTimeToMinutes(b.time) - parseTimeToMinutes(a.time));
  const pFiltered = pq ? sortedPunches.filter(p =>
    String(p.id).toLowerCase().includes(pq) ||
    String(p.name).toLowerCase().includes(pq) ||
    String(p.dept).toLowerCase().includes(pq) ||
    String(p.action).toLowerCase().includes(pq)
  ) : sortedPunches;

  const pCountEl = document.getElementById('punchCount');
  if (pCountEl) pCountEl.textContent = pFiltered.length;

  const feedBody = document.getElementById('feedTableBody');
  if (feedBody) {
    if (!pFiltered.length) {
      feedBody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px;">No punches found for today</td></tr>';
    } else {
      feedBody.innerHTML = pFiltered.map((p, idx) => {
        const b = getActionBadge(p.action, p.exitReason || p.reason);
        return `<tr>
          <td><div class="t-emp-name">${p.name}${p.queued ? '<span class="queued-tag">Queued</span>' : ''}</div><div class="t-emp-sub">${p.id} &bull; ${p.dept}</div></td>
          <td><span class="badge ${b.cls}"><span class="badge-dot"></span>${b.label}</span>${b.sub ? `<div class="gate-reason-sub">${b.sub}</div>` : ''}</td>
          <td style="font-variant-numeric:tabular-nums;color:var(--muted);font-weight:600;white-space:nowrap;">${p.time}</td>
          <td style="text-align:center;"><button type="button" class="feed-del" data-del-idx="${idx}" aria-label="Delete">&times;</button></td>
        </tr>`;
      }).join('');

      feedBody.querySelectorAll('.feed-del').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = pFiltered[parseInt(btn.dataset.delIdx, 10)];
          if (!item) return;
          pendingDeleteRecord = item;
          const msg = document.getElementById('confirmMsg');
          if (msg) msg.textContent = `Delete ${item.action} punch for ${item.name} (${item.id}) at ${item.time}?`;
          document.getElementById('confirmModal')?.classList.add('open');
        });
      });
    }
  }
}

/* -------------------- DELETE MODAL -------------------- */
function closeConfirmModal() {
  pendingDeleteRecord = null;
  document.getElementById('confirmModal')?.classList.remove('open');
}
document.getElementById('confirmCancel')?.addEventListener('click', closeConfirmModal);
document.getElementById('confirmBackdrop')?.addEventListener('click', closeConfirmModal);
document.getElementById('confirmDelete')?.addEventListener('click', async () => {
  const target = pendingDeleteRecord;
  closeConfirmModal();
  if (!target) return;

  if (target.queued) {
    offlineQueue = offlineQueue.filter(q => !(q.id === target.id && q.date === target.date && q.action === target.action && q.time === target.time));
  } else {
    attendance = attendance.filter(r => !(r.id === target.id && r.date === target.date && r.action === target.action && r.time === target.time));
    if (CONFIG.API_URL && navigator.onLine) {
      try {
        await fetch(CONFIG.API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'deletePunch', payload: target })
        });
      } catch (_) {}
    }
  }
  saveState();
  renderAll();
  showToast('Punch deleted');
});

/* -------------------- STANDBY SCANNER UI & TOGGLE -------------------- */
function setScannerStandbyUI(isLive, label = '') {
  const card = document.getElementById('scannerCard');
  const txt = document.getElementById('camText');
  if (!card || !txt) return;

  if (isLive) {
    const color = ACTION_COLORS[label] || ACTION_COLORS[activeAction] || '#16a34a';
    card.style.setProperty('--active-color', color);
    card.classList.add('is-live');
    txt.textContent = `Scanning: ${label}`;
  } else {
    card.classList.remove('is-live');
    card.style.setProperty('--active-color', '#16a34a');
    txt.textContent = 'Camera Ready (Standby)';
  }
}

async function stopScanner() {
  scannerOpen = false;
  scannerAction = null;
  lastScanCode = null;
  lastScanAt = 0;
  setScannerStandbyUI(false);
  if (scanner) {
    try { await scanner.stop(); } catch (_) {}
    scanner = null;
  }
}

async function startScanner(label, baseAction) {
  if (scannerOpen && scanner) {
    scannerAction = baseAction || label;
    setScannerStandbyUI(true, label);
    return;
  }
  lastScanCode = null;
  lastScanAt = 0;
  scannerOpen = true;
  scannerAction = baseAction || label;
  setScannerStandbyUI(true, label);

  if (typeof Html5Qrcode !== 'undefined') {
    try {
      scanner = new Html5Qrcode('qr-reader');
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 12 },
        decodedText => {
          const now = Date.now();
          if (decodedText === lastScanCode && now - lastScanAt < 2000) return;
          lastScanCode = decodedText;
          lastScanAt = now;
          playBeep('scan');
          recordPunch(decodedText, 'QR Scan');
        },
        () => {}
      );
    } catch (_) {
      showToast('Camera unavailable — use Manual Entry');
      stopScanner();
    }
  }
}

document.getElementById('stopBtn')?.addEventListener('click', stopScanner);

function updateGateOutSubState() {
  const gateSub = document.getElementById('gateOutSub');
  if (!gateSub) return;
  const isGateOut = activeAction === 'Gate Out';
  gateSub.classList.toggle('open', isGateOut);
  gateSub.setAttribute('aria-disabled', isGateOut ? 'false' : 'true');
  gateSub.querySelectorAll('.gate-sub-btn').forEach(btn => {
    btn.disabled = !isGateOut;
    btn.classList.toggle('active', isGateOut && btn.dataset.reason === gateOutReason);
  });
}

/* Action Cards Click Handler */
document.querySelectorAll('.act-card').forEach(card => {
  let lastTapAt = 0;
  card.addEventListener('click', () => {
    const clickedAction = card.dataset.action;
    const now = Date.now();
    const isDoubleTap = (now - lastTapAt) < 350;
    lastTapAt = now;

    document.querySelectorAll('.act-card').forEach(c => c.classList.remove('active'));
    card.classList.add('active');
    activeAction = clickedAction;

    if (clickedAction === 'Gate Out') {
      gateOutReason = '';
      updateGateOutSubState();
      if (isDoubleTap) { setEntryMode('manual'); return; }
      if (scannerOpen) {
        stopScanner();
        showToast('Camera turned OFF');
      } else {
        setScannerStandbyUI(false);
        showToast('Select Factory Work or Personal Work');
      }
      return;
    }

    gateOutReason = '';
    updateGateOutSubState();

    if (isDoubleTap) {
      setEntryMode('manual');
      const sel = document.getElementById('manualActionSelect');
      if (sel) sel.value = clickedAction;
      document.getElementById('manualId')?.focus();
      return;
    }

    if (document.getElementById('paneManual')?.classList.contains('active')) {
      const sel = document.getElementById('manualActionSelect');
      if (sel) sel.value = clickedAction;
      return;
    }

    if (scannerOpen && scannerAction === clickedAction) {
      stopScanner();
      showToast('Scanner closed');
    } else {
      startScanner(clickedAction, clickedAction);
    }
  });
});

/* Gate Out Reason Sub-Buttons (Toggle Camera ON / OFF) */
document.querySelectorAll('.gate-sub-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (activeAction !== 'Gate Out') return;
    const reason = btn.dataset.reason; // "Factory Work" or "Personal Work"
    const label = `Gate Out (${reason})`;

    if (gateOutReason === reason && scannerOpen) {
      gateOutReason = '';
      updateGateOutSubState();
      stopScanner();
      showToast('Camera turned OFF');
      return;
    }

    gateOutReason = reason;
    updateGateOutSubState();
    if (!document.getElementById('paneManual')?.classList.contains('active')) {
      startScanner(label, 'Gate Out');
    }
  });
});

/* -------------------- RECORD PUNCH (Column H exitReason, Column N plain note) -------------------- */
function recordPunch(rawId, sourceNote = 'QR Scan', overrideAction = null, overrideDateIso = null, overrideTime12 = null) {
  const ids = String(rawId || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  if (!ids.length) {
    playBeep('error');
    showBanner('Enter an employee ID', '', true);
    return;
  }

  let finalAction = overrideAction || activeAction;
  let exitReason = '-';

  if (finalAction === 'Gate Out (FW)' || finalAction === 'Gate Out (Factory Work)') {
    finalAction = 'Gate Out';
    exitReason = 'Factory Work';
  } else if (finalAction === 'Gate Out (PW)' || finalAction === 'Gate Out (Personal Work)') {
    finalAction = 'Gate Out';
    exitReason = 'Personal';
  } else if (finalAction === 'Gate Out') {
    if (!gateOutReason) {
      playBeep('error');
      showBanner('Select Factory Work or Personal Work first', '', true);
      return;
    }
    exitReason = gateOutReason === 'Factory Work' ? 'Factory Work' : 'Personal';
  }

  const dateKey = formatDateKeyFromIso(overrideDateIso || getTodayIso());
  const timeVal = overrideTime12 || nowTime12();
  const modeVal = navigator.onLine ? 'Online' : 'Offline';

  const newRecords = [];
  ids.forEach(raw => {
    const id = normalizeId(raw);
    const emp = employees.find(e => normalizeId(e.id) === id);
    if (!emp) return;
    newRecords.push({
      id,
      empId: id,
      date: dateKey,
      name: emp.name,
      dept: emp.dept || 'General',
      action: finalAction,
      time: timeVal,
      timestamp: timeVal,
      exitReason, // Column H
      reason: exitReason,
      mode: modeVal,
      notes: sourceNote // Column N (plain "QR Scan" or "Manual Entry")
    });
  });

  if (!newRecords.length) {
    playBeep('error');
    showBanner('Employee not found', '', true);
    return;
  }

  offlineQueue.push(...newRecords);
  saveState();
  renderAll();
  flushOfflineQueue();

  playBeep('success');
  showBanner(
    newRecords.length === 1 ? `${newRecords[0].name} — ${finalAction}` : `${newRecords.length} employees — ${finalAction}`,
    timeVal,
    false
  );

  const inp = document.getElementById('manualId');
  if (inp) inp.value = '';
  document.getElementById('manualClearBtn')?.classList.remove('show');
  updateEmpPreview('');
}

/* -------------------- MANUAL ENTRY & PREVIEW -------------------- */
function updateEmpPreview(raw) {
  const card = document.getElementById('empPreviewCard');
  if (!card) return;
  const ids = String(raw || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  if (!ids.length) { card.classList.remove('show', 'error'); card.innerHTML = ''; return; }
  const emp = employees.find(e => normalizeId(e.id) === normalizeId(ids[0]));
  if (!emp) {
    card.classList.add('show', 'error');
    card.innerHTML = `<span style="font-size:12px;font-weight:700;">Employee not found (${ids[0]})</span>`;
    return;
  }
  card.classList.remove('error');
  card.classList.add('show');
  card.innerHTML = `<div><div class="t-emp-name">${emp.name} <span class="emp-id-pill">${emp.id}</span></div><div class="t-emp-sub">${emp.dept}</div></div>`;
}

document.getElementById('manualId')?.addEventListener('input', e => {
  document.getElementById('manualClearBtn')?.classList.toggle('show', e.target.value.length > 0);
  updateEmpPreview(e.target.value);
});
document.getElementById('manualClearBtn')?.addEventListener('click', () => {
  const inp = document.getElementById('manualId');
  if (inp) inp.value = '';
  document.getElementById('manualClearBtn')?.classList.remove('show');
  updateEmpPreview('');
});

document.getElementById('manualMarkBtn')?.addEventListener('click', () => {
  const selAction = document.getElementById('manualActionSelect')?.value || activeAction;
  const dIso = document.getElementById('manualDate')?.value || getTodayIso();
  const t24 = document.getElementById('manualTime')?.value || '';
  recordPunch(
    document.getElementById('manualId')?.value,
    'Manual Entry',
    selAction,
    dIso,
    t24 ? formatTime24To12(t24) : nowTime12()
  );
});

document.getElementById('manualDate')?.addEventListener('change', e => {
  const disp = document.getElementById('manualDateDisplay');
  if (disp) disp.textContent = formatDateKeyFromIso(e.target.value);
});

function setEntryMode(mode) {
  const isManual = mode === 'manual';
  document.querySelectorAll('.mode-tab[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  const track = document.getElementById('modeTrack');
  if (track) track.style.transform = isManual ? 'translate3d(-50%, 0, 0)' : 'translate3d(0%, 0, 0)';
  document.getElementById('paneScan')?.classList.toggle('active', !isManual);
  document.getElementById('paneManual')?.classList.toggle('active', isManual);
  document.getElementById('manualMarkBtn')?.classList.toggle('show', isManual);
  if (isManual) {
    stopScanner();
    const dInp = document.getElementById('manualDate');
    const disp = document.getElementById('manualDateDisplay');
    const tInp = document.getElementById('manualTime');
    if (dInp && !dInp.value) dInp.value = getTodayIso();
    if (disp) disp.textContent = formatDateKeyFromIso(dInp?.value || getTodayIso());
    if (tInp && !tInp.value) tInp.value = getNowTime24();
  }
}
document.querySelectorAll('.mode-tab[data-mode]').forEach(btn => btn.addEventListener('click', () => setEntryMode(btn.dataset.mode)));

/* -------------------- FILTERS, SEARCH, TABS & SETTINGS -------------------- */
function setFilter(next) {
  activeFilter = (activeFilter === next && next !== 'all') ? 'all' : next;
  document.querySelectorAll('.kpi-simple').forEach(el => el.classList.toggle('active', el.dataset.kpi === activeFilter));
  document.querySelectorAll('.kpi-split-card').forEach(el => el.classList.toggle('active', activeFilter.startsWith(el.dataset.kpi + ':')));
  document.querySelectorAll('.split-btn, .break-summary, .break-seg-btn').forEach(el => el.classList.toggle('active', el.dataset.filter === activeFilter));
  renderAll();
}
document.querySelectorAll('.kpi-simple').forEach(b => b.addEventListener('click', () => setFilter(b.dataset.kpi)));
document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => setFilter(b.dataset.filter)));

function bindSearch(inpId, clrId) {
  const inp = document.getElementById(inpId), clr = document.getElementById(clrId);
  if (!inp || !clr) return;
  inp.addEventListener('input', () => { clr.classList.toggle('show', inp.value.length > 0); renderAll(); });
  clr.addEventListener('click', () => { inp.value = ''; clr.classList.remove('show'); renderAll(); });
}
bindSearch('empSearch', 'empSearchClear');
bindSearch('punchSearch', 'punchSearchClear');

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const pageId = btn.dataset.page;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.page === pageId));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === pageId));
    if (pageId !== 'pageAttendance' && scannerOpen) stopScanner();
  });
});

// Auto-hide scrollbar indicator for Daily Punches
const punchScrollEl = document.getElementById('punchTableScroll');
let scrollTimer = null;
punchScrollEl?.addEventListener('scroll', () => {
  punchScrollEl.classList.add('is-scrolling');
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => punchScrollEl.classList.remove('is-scrolling'), 700);
}, { passive: true });

// Header controls & Drawer
function syncThemeIcon() {
  const icon = document.getElementById('themeIcon');
  if (!icon) return;
  const isDark = document.documentElement.classList.contains('dark');
  icon.innerHTML = isDark
    ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
}
document.getElementById('syncBtn')?.addEventListener('click', () => { flushOfflineQueue(); fetchSheetData(true); });
document.getElementById('themeBtn')?.addEventListener('click', () => {
  document.documentElement.classList.toggle('dark');
  syncThemeIcon();
  saveState();
});
const drawer = document.getElementById('drawer');
document.getElementById('menuBtn')?.addEventListener('click', () => drawer?.classList.add('open'));
document.getElementById('drawerBg')?.addEventListener('click', () => drawer?.classList.remove('open'));
document.getElementById('drawerClose')?.addEventListener('click', () => drawer?.classList.remove('open'));

function applyScale() {
  document.documentElement.style.setProperty('--ui-scale', uiScale.toFixed(2));
  const pct = document.getElementById('sizePercent');
  if (pct) pct.textContent = Math.round(uiScale * 100) + '%';
  saveState();
}
document.getElementById('sizeMinus')?.addEventListener('click', () => { uiScale = Math.max(0.85, uiScale - 0.05); applyScale(); });
document.getElementById('sizePlus')?.addEventListener('click', () => { uiScale = Math.min(1.30, uiScale + 0.05); applyScale(); });
document.getElementById('sizeReset')?.addEventListener('click', () => { uiScale = 1.00; applyScale(); });

// Hard Refresh & Clear Cache
document.getElementById('hardRefreshBtn')?.addEventListener('click', async () => {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch (_) {}
  window.location.reload();
});

// Register Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

/* -------------------- INIT -------------------- */
loadState();
applyScale();
updateNetworkStatus();
const todayPill = document.getElementById('todayDatePill');
if (todayPill) todayPill.textContent = formatTodayDisplay();
updateGateOutSubState();
renderAll();
fetchSheetData(false);
