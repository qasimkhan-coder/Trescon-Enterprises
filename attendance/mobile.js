'use strict';

/* =========================================================================
   1. CONFIGURATION & API ENDPOINT
   ========================================================================= */
const CONFIG = {
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwELLG1gopu3ZXIYP8itYye93ABj-kYTmqimbug9q9Ij3Q_REGaYHpegTvXLay6oZEKdg/exec',
  STORAGE_KEYS: {
    STAFF: 'trescon_qr_staff_v2',
    PUNCHES: 'trescon_qr_punches_v2',
    QUEUE: 'trescon_qr_queue_v2',
    DEL_QUEUE: 'trescon_qr_del_queue_v2',
    THEME: 'trescon_qr_theme_v1',
    SCALE: 'trescon_ui_scale'
  },
  DAILY_WAGER_ACTIONS: new Set(['Clock In', 'Clock Out']),
  ALL_ACTIONS: ['Clock In', 'Clock Out', 'Break', 'Break Out', 'Gate Out', 'Gate In'],
  SCAN_COOLDOWN_MS: 1800,
  /* Next-day auto-close cutoff hour (09:00 AM factory start time) */
  AUTO_CLOSE_HOUR: 9,
  AUTO_CLOSE_TIME_LABEL: '09:00 AM'
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const state = {
  staff: [],
  punches: [],
  queue: [],
  deleteQueue: [],
  filter: 'all',
  selectedAction: 'Clock In',
  gateOutReason: 'Factory Work',
  html5Qr: null,
  isScanning: false,
  isSyncing: false,
  lastScan: { id: '', at: 0 },
  audioCtx: null,
  pendingDeleteUid: null,
  uiScale: 1.00
};

/* =========================================================================
   2. GENERAL HELPER & FORMATTING FUNCTIONS
   ========================================================================= */
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function normalizeEmpId(raw) {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return '';
  if (/^\d+$/.test(clean)) return `EMP-${clean.padStart(3, '0')}`;
  if (/^EMP-?\d+$/.test(clean)) {
    const num = clean.replace(/^EMP-?/, '');
    return `EMP-${num.padStart(3, '0')}`;
  }
  return clean;
}

function numericEmpId(id) {
  const m = String(id || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : 999999;
}

function getTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getYesterdayIso() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getNowTime24() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDateLabel(isoDate) {
  const src = isoDate || getTodayIso();
  const [y, m, d] = src.split('-');
  const mi = parseInt(m, 10) - 1;
  if (!y || mi < 0 || mi > 11 || !d) return src;
  return `${String(d).padStart(2, '0')} ${MONTHS[mi]} ${y}`;
}

/* Format used strictly for Google Apps Script API queries (DD-MMM-YYYY) */
function formatDateForApi(isoDate) {
  const src = isoDate || getTodayIso();
  const [y, m, d] = src.split('-');
  const mi = parseInt(m, 10) - 1;
  if (!y || mi < 0 || mi > 11 || !d) return src;
  return `${String(d).padStart(2, '0')}-${MONTHS[mi]}-${y}`;
}
  return s;
}

function formatTime24To12(hhmm) {
  if (!hhmm) return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mStr || '00'} ${suffix}`;
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 0;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ap = m[3].toUpperCase();
  if (ap === 'PM' && hh !== 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  return hh * 60 + mm;
}

function normalizePayType(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (v.includes('daily') || v.includes('wager') || v === 'dw' || v.includes('dihadi')) return 'daily';
  return 'salary';
}

function getBaseAction(actionLabel) {
  const s = String(actionLabel || '').trim();
  if (/^Gate Out/i.test(s)) return 'Gate Out';
  return s;
}

function hasValidApiUrl() {
  return Boolean(CONFIG.APPS_SCRIPT_URL) && !CONFIG.APPS_SCRIPT_URL.includes('REPLACE_WITH_YOUR_DEPLOYMENT_ID');
}

function playBeep(type = 'success') {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!state.audioCtx) state.audioCtx = new AC();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();
    const now = state.audioCtx.currentTime;
    const tone = (freq, start, dur, vol = 0.14) => {
      const osc = state.audioCtx.createOscillator();
      const gain = state.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.linearRampToValueAtTime(vol, now + start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(state.audioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };
    if (type === 'open') tone(620, 0, 0.09, 0.10);
    else if (type === 'scan') tone(1040, 0, 0.09, 0.16);
    else if (type === 'success') { tone(740, 0, 0.08, 0.14); tone(988, 0.09, 0.12, 0.14); }
    else if (type === 'error') { tone(260, 0, 0.12, 0.16); tone(220, 0.13, 0.14, 0.14); }
  } catch (_) {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

let bannerTimer = null;
function showScanBanner(text, time = '', isError = false) {
  const el = document.getElementById('scanBanner');
  if (!el) return;
  document.getElementById('bannerText').textContent = text;
  document.getElementById('bannerTime').textContent = time || '';
  el.classList.toggle('error', Boolean(isError));
  el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function animateNumber(el, target, duration = 450) {
  if (!el) return;
  const startTime = performance.now();
  function tick(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const ease = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(target * ease);
    if (progress < 1) requestAnimationFrame(tick);
    else el.textContent = target;
  }
  requestAnimationFrame(tick);
}

/* =========================================================================
   3. LOCAL STORAGE PERSISTENCE
   ========================================================================= */
function saveCache() {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.STAFF, JSON.stringify(state.staff));
    localStorage.setItem(CONFIG.STORAGE_KEYS.PUNCHES, JSON.stringify(state.punches));
    localStorage.setItem(CONFIG.STORAGE_KEYS.QUEUE, JSON.stringify(state.queue));
    localStorage.setItem(CONFIG.STORAGE_KEYS.DEL_QUEUE, JSON.stringify(state.deleteQueue));
  } catch (_) {}
}

function loadCache() {
  try {
    state.staff = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.STAFF) || '[]');
    state.punches = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.PUNCHES) || '[]');
    state.queue = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.QUEUE) || '[]');
    state.deleteQueue = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.DEL_QUEUE) || '[]');
  } catch (_) {
    state.staff = [];
    state.punches = [];
    state.queue = [];
    state.deleteQueue = [];
  }
}

/* =========================================================================
   4. ATTENDANCE RULES & CONDITIONS ENGINE (EDIT FUTURE RULES HERE)
   -------------------------------------------------------------------------
   ACTIVE RULES:
   [R1] Clock In is required first before any other action.
   [R2] Daily Wager employees are only allowed Clock In and Clock Out.
   [R3] Break is only allowed when Clocked In and NOT currently Gate Out
        (must be inside the factory: either Clock In or Gate In completed).
   [R4] Break Out is only allowed when a Break is currently open.
   [R5] Gate Out requires a reason sub-tag: "Factory Work" or "Personal Work".
   [R6] Gate In is only allowed when Gate Out is currently open.
   [R7] Direct Clock Out IS ALLOWED while Gate Out is open (no Gate In needed).
   [R8] Overnight Shift: Employees without Clock Out do NOT reset at 12:00 AM.
   [R9] Auto-Close Cutoff: Any unclosed overnight shift is automatically closed
        at 09:00 AM on the next day when factory timing begins.
   ========================================================================= */

/**
 * Returns chronological punches for an employee, including active overnight
 * punches from the previous day if the shift was never closed.
 */
function getActiveShiftPunchesFor(empId, todayLabel, yesterdayLabel) {
  const todayPunches = state.punches
    .filter(p => p.id === empId && normalizeDateKey(p.date) === todayLabel)
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));

  const yestPunches = state.punches
    .filter(p => p.id === empId && normalizeDateKey(p.date) === yesterdayLabel)
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));

  const yestClockIn = yestPunches.some(p => getBaseAction(p.action) === 'Clock In');
  const yestClockOut = yestPunches.some(p => getBaseAction(p.action) === 'Clock Out');
  const hasOpenOvernight = yestClockIn && !yestClockOut;

  /* Rule [R8]: Carry over yesterday's unclosed shift until 09:00 AM or Clock Out */
  if (hasOpenOvernight) {
    return {
      punches: [...yestPunches, ...todayPunches],
      isOvernight: true,
      shiftDate: yesterdayLabel
    };
  }

  return {
    punches: todayPunches,
    isOvernight: false,
    shiftDate: todayLabel
  };
}

/**
 * Rule [R9]: Automatically closes any unclosed overnight shift once the
 * current time reaches or passes 09:00 AM (factory start time).
 */
async function enforceOvernightAutoClose() {
  const now = new Date();
  if (now.getHours() < CONFIG.AUTO_CLOSE_HOUR) return;

  const todayLabel = formatDateLabel(getTodayIso());
  const yesterdayLabel = formatDateLabel(getYesterdayIso());
  let autoClosedCount = 0;

  for (const emp of state.staff) {
    const yestPunches = state.punches.filter(
      p => p.id === emp.id && normalizeDateKey(p.date) === yesterdayLabel
    );
    const hasIn = yestPunches.some(p => getBaseAction(p.action) === 'Clock In');
    const hasOut = yestPunches.some(p => getBaseAction(p.action) === 'Clock Out');

    if (hasIn && !hasOut) {
      const autoPunch = {
        uid: `${emp.id}-autoclose-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        seq: Date.now() + autoClosedCount,
        id: emp.id,
        name: emp.name,
        dept: emp.dept,
        action: 'Clock Out',
        status: 'out',
        date: todayLabel,
        time: CONFIG.AUTO_CLOSE_TIME_LABEL,
        mode: navigator.onLine ? 'Online' : 'Offline',
        notes: 'Auto Clock Out (09:00 AM cutoff)',
        pending: !navigator.onLine
      };
      state.punches.unshift(autoPunch);
      autoClosedCount++;

      if (navigator.onLine && hasValidApiUrl()) {
        postToSheet({ action: 'punch', payload: autoPunch }).catch(() => {
          autoPunch.pending = true;
          state.queue.push(autoPunch);
          saveCache();
        });
      } else {
        state.queue.push(autoPunch);
      }
    }
  }

  if (autoClosedCount > 0) {
    saveCache();
    showToast(`Auto-closed ${autoClosedCount} overnight shift(s) at ${CONFIG.AUTO_CLOSE_TIME_LABEL}`);
  }
}

/**
 * Computes current live status of an employee for Home KPIs and rule checks.
 */
function computeEmpDayState(emp, todayLabel, yesterdayLabel) {
  const shift = getActiveShiftPunchesFor(emp.id, todayLabel, yesterdayLabel);
  let hasClockIn = false;
  let hasClockOut = false;
  let breakOpen = false;
  let gateOpen = false;
  let hasBreakToday = false;
  let breakState = null;
  let lastAction = 'Absent';
  let lastTime = '--';
  let status = 'absent';

  for (const p of shift.punches) {
    const base = getBaseAction(p.action);
    lastAction = p.action;
    lastTime = p.time || '--';

    if (base === 'Clock In') {
      hasClockIn = true;
      status = 'working';
    } else if (base === 'Clock Out') {
      hasClockOut = true;
      breakOpen = false;
      gateOpen = false;
      status = 'out';
    } else if (base === 'Break') {
      breakOpen = true;
      hasBreakToday = true;
      breakState = 'on';
      status = 'break';
    } else if (base === 'Break Out') {
      breakOpen = false;
      breakState = 'ret';
      status = gateOpen ? 'gateout' : 'break';
    } else if (base === 'Gate Out') {
      gateOpen = true;
      status = 'gateout';
    } else if (base === 'Gate In') {
      gateOpen = false;
      status = breakOpen ? 'break' : 'working';
    }
  }

  return {
    empPunches: shift.punches,
    isOvernight: shift.isOvernight,
    shiftDate: shift.shiftDate,
    hasClockIn,
    hasClockOut,
    breakOpen,
    gateOpen,
    hasBreakToday,
    breakState,
    lastAction,
    lastTime,
    status
  };
}

/**
 * Validates whether a requested punch action is allowed for an employee.
 * Returns { ok: true } or { ok: false, reason: 'English message' }.
 */
function validatePunch(emp, actionLabel, todayLabel, yesterdayLabel) {
  if (!emp) return { ok: false, reason: 'Employee not found in master staff list.' };
  if (String(emp.status || 'Active').toLowerCase() === 'inactive') {
    return { ok: false, reason: `${emp.id} is marked as Inactive.` };
  }

  const baseAction = getBaseAction(actionLabel);

  /* [R2] Daily Wager restriction */
  if (normalizePayType(emp.payType) === 'daily' && !CONFIG.DAILY_WAGER_ACTIONS.has(baseAction)) {
    return { ok: false, reason: 'Daily Wager staff: only Clock In and Clock Out are allowed.' };
  }

  const day = computeEmpDayState(emp, todayLabel, yesterdayLabel);

  switch (baseAction) {
    case 'Clock In':
      if (day.hasClockIn && !day.hasClockOut) {
        return { ok: false, reason: 'Employee is already Clocked In.' };
      }
      if (day.hasClockIn && day.hasClockOut && !day.isOvernight) {
        return { ok: false, reason: 'Clock In is allowed only once per day.' };
      }
      return { ok: true };

    case 'Clock Out':
      /* [R1] Clock In required first */
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required first.' };
      if (day.hasClockOut) return { ok: false, reason: 'Employee has already Clocked Out.' };
      if (day.breakOpen) return { ok: false, reason: 'Complete Break Out before Clock Out.' };
      /* [R7] Direct Clock Out IS ALLOWED while Gate Out is open */
      return { ok: true };

    case 'Break':
      /* [R1] & [R3] Clock In required, cannot be Gate Out */
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required before starting a Break.' };
      if (day.hasClockOut) return { ok: false, reason: 'Cannot start a Break after Clock Out.' };
      if (day.gateOpen) return { ok: false, reason: 'Employee is currently Gate Out. Complete Gate In first.' };
      if (day.breakOpen) return { ok: false, reason: 'Break is already open. Complete Break Out first.' };
      return { ok: true };

    case 'Break Out':
      /* [R1] & [R4] Break must be open first */
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required first.' };
      if (!day.breakOpen) return { ok: false, reason: 'Break Out is only allowed when Break is open.' };
      return { ok: true };

    case 'Gate Out':
      /* [R1] Clock In required */
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required before Gate Out.' };
      if (day.hasClockOut) return { ok: false, reason: 'Cannot mark Gate Out after Clock Out.' };
      if (day.gateOpen) return { ok: false, reason: 'Gate Out is already open. Complete Gate In first.' };
      return { ok: true };

    case 'Gate In':
      /* [R1] & [R6] Gate Out must be open first */
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required first.' };
      if (!day.gateOpen) return { ok: false, reason: 'Gate In is only allowed when Gate Out is open.' };
      return { ok: true };

    default:
      return { ok: false, reason: 'Invalid attendance action.' };
  }
}

/* =========================================================================
   5. GOOGLE SHEETS API & OFFLINE SYNC QUEUES
   ========================================================================= */
function updateNetworkDot() {
  const wrap = document.getElementById('netDotWrap');
  if (!wrap) return;
  const pendingTotal = state.queue.length + state.deleteQueue.length;
  wrap.classList.remove('offline', 'syncing');

  if (state.isSyncing) {
    wrap.classList.add('syncing');
    wrap.title = 'Syncing...';
  } else if (!navigator.onLine) {
    wrap.classList.add('offline');
    wrap.title = pendingTotal ? `Offline (${pendingTotal} queued)` : 'Offline';
  } else {
    wrap.title = pendingTotal ? `Online (${pendingTotal} pending sync)` : 'Online';
  }
}

function normalizeStaffRow(row) {
  const id = normalizeEmpId(row.id || row.empId || row['QR Badge Link / Value'] || '');
  return {
    id,
    name: String(row.name || row.fullName || row['Full Name'] || id).trim(),
    dept: String(row.dept || row.department || row['Department / Section'] || 'General').trim(),
    designation: String(row.designation || row['Designation'] || '').trim(),
    payType: normalizePayType(row.slDw ?? row['SL / DW'] ?? row.payType ?? row['Pay Type'] ?? 'salary'),
    status: String(row.status || row['Status'] || 'Active').trim()
  };
}

function normalizePunchRow(row, idx = 0) {
  const id = normalizeEmpId(row.id || row.empId || row['QR / EMP ID'] || '');
  const action = String(row.action || row['Action'] || 'Clock In').trim();
  const base = getBaseAction(action);
  const status =
    base === 'Clock Out' ? 'out' :
    base === 'Gate Out' ? 'gateout' :
    base === 'Gate In' ? 'gatein' :
    base === 'Break' ? 'break' :
    base === 'Break Out' ? 'return' : 'working';
  const date = normalizeDateKey(row.date || row['Date'] || formatDateLabel(getTodayIso()));
  const time = String(row.time || row['Timestamp'] || '').trim();
  return {
    uid: row.uid || `${id}|${date}|${action}|${time}|${idx}`,
    seq: Number(row.seq || idx + 1),
    id,
    name: String(row.name || row['Employee Name'] || id).trim(),
    dept: String(row.dept || row['Department / Section'] || 'General').trim(),
    action,
    status,
    date,
    time,
    mode: String(row.mode || row['Device / Mode'] || 'Online').trim(),
    notes: String(row.notes || row['Notes / Remarks'] || '').trim(),
    pending: Boolean(row.pending)
  };
}

function isSamePunchRecord(a, b) {
  return (
    normalizeEmpId(a.id) === normalizeEmpId(b.id) &&
    normalizeDateKey(a.date) === normalizeDateKey(b.date) &&
    String(a.action || '').trim().toLowerCase() === String(b.action || '').trim().toLowerCase() &&
    String(a.time || '').trim().toLowerCase() === String(b.time || '').trim().toLowerCase()
  );
}

async function fetchSheetData() {
  if (!hasValidApiUrl() || !navigator.onLine) {
    updateNetworkDot();
    return;
  }

  state.isSyncing = true;
  updateNetworkDot();
  try {
    const todayIso = getTodayIso();
    const todayLabel = formatDateLabel(todayIso);
    const todayApiDate = formatDateForApi(todayIso);
    const yesterdayLabel = formatDateLabel(getYesterdayIso());
    const url = `${CONFIG.APPS_SCRIPT_URL}?action=bootstrap&date=${encodeURIComponent(todayApiDate)}&_=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (Array.isArray(data.employees)) {
      state.staff = data.employees.map(normalizeStaffRow).filter(e => e.id);
    }
    if (Array.isArray(data.attendance)) {
      const serverPunches = data.attendance
        .map((r, i) => normalizePunchRow(r, i))
        .filter(p => p.date === todayLabel || p.date === yesterdayLabel)
        .filter(p => !state.deleteQueue.some(d => isSamePunchRecord(d, p)));

      const pendingPunches = state.queue
        .map((q, i) => normalizePunchRow({ ...q, pending: true }, 100000 + i));

      state.punches = [...pendingPunches, ...serverPunches];
    }

    await enforceOvernightAutoClose();
    saveCache();
    renderAll(true);
  } catch (err) {
    console.error('Sheet fetch error:', err);
    showToast('Cloud sync failed. Using cached data.');
  } finally {
    state.isSyncing = false;
    updateNetworkDot();
  }
}

async function postToSheet(body) {
  if (!hasValidApiUrl()) return false;
  const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json().catch(() => ({ ok: true }));
  return json.status !== 'error' && json.ok !== false;
}

async function flushQueues() {
  if (!navigator.onLine || state.isSyncing) return;
  if (!state.queue.length && !state.deleteQueue.length) return;

  state.isSyncing = true;
  updateNetworkDot();

  const remainingDeletes = [];
  for (const delItem of state.deleteQueue) {
    try {
      const ok = await postToSheet({ action: 'deletePunch', payload: delItem });
      if (!ok) remainingDeletes.push(delItem);
    } catch (_) {
      remainingDeletes.push(delItem);
    }
  }
  state.deleteQueue = remainingDeletes;

  const remainingPunches = [];
  for (const item of state.queue) {
    try {
      const ok = await postToSheet({ action: 'punch', payload: item });
      if (!ok) remainingPunches.push(item);
    } catch (_) {
      remainingPunches.push(item);
    }
  }
  state.queue = remainingPunches;

  state.punches = state.punches.map(p => ({
    ...p,
    pending: state.queue.some(q => q.uid === p.uid)
  }));

  saveCache();
  state.isSyncing = false;
  updateNetworkDot();
  renderAll(false);
}

/* =========================================================================
   6. MARK & DELETE ATTENDANCE PUNCHES
   ========================================================================= */
async function markPunch(rawId, opts = {}) {
  const id = normalizeEmpId(rawId);
  if (!id) {
    playBeep('error');
    showScanBanner('Please enter a valid employee ID.', '', true);
    return;
  }

  const emp = state.staff.find(e => e.id === id);
  const todayLabel = formatDateLabel(getTodayIso());
  const yesterdayLabel = formatDateLabel(getYesterdayIso());

  const chosenAction = opts.action || (
    state.selectedAction === 'Gate Out'
      ? `Gate Out (${state.gateOutReason})`
      : state.selectedAction
  );

  const check = validatePunch(emp, chosenAction, todayLabel, yesterdayLabel);
  if (!check.ok) {
    playBeep('error');
    showScanBanner(check.reason, id, true);
    showToast(check.reason);
    return;
  }

  const base = getBaseAction(chosenAction);
  const status =
    base === 'Clock Out' ? 'out' :
    base === 'Gate Out' ? 'gateout' :
    base === 'Gate In' ? 'gatein' :
    base === 'Break' ? 'break' :
    base === 'Break Out' ? 'return' : 'working';

  const time = opts.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const punchDate = opts.date ? normalizeDateKey(opts.date) : todayLabel;

  const punch = {
    uid: `${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    seq: Date.now(),
    id,
    name: emp.name,
    dept: emp.dept,
    action: chosenAction,
    status,
    date: punchDate,
    time,
    mode: navigator.onLine ? 'Online' : 'Offline',
    notes: opts.notes || '',
    pending: !navigator.onLine
  };

  state.punches.unshift(punch);
  if (!navigator.onLine) state.queue.push(punch);

  const manualInput = document.getElementById('manualId');
  const manualClear = document.getElementById('manualClearBtn');
  if (manualInput) manualInput.value = '';
  if (manualClear) manualClear.classList.remove('show');
  closeManualMeta();

  saveCache();
  renderAll(false);
  playBeep('success');
  showScanBanner(`${emp.name} — ${chosenAction}`, time, false);

  if (navigator.onLine && hasValidApiUrl()) {
    try {
      await postToSheet({ action: 'punch', payload: punch });
    } catch (_) {
      punch.pending = true;
      state.queue.push(punch);
      saveCache();
      updateNetworkDot();
      showToast('Saved offline. Queued for sync.');
    }
  } else {
    updateNetworkDot();
    showToast('Saved offline. Will sync when online.');
  }
}

function openDeleteConfirm(uid) {
  const entry = state.punches.find(p => p.uid === uid);
  if (!entry) return;
  state.pendingDeleteUid = uid;
  const msg = document.getElementById('confirmMsg');
  if (msg) {
    msg.textContent = `Delete ${entry.action} punch for ${entry.name} (${entry.id}) at ${entry.time}?`;
  }
  document.getElementById('confirmModal')?.classList.add('open');
}

function closeDeleteConfirm() {
  state.pendingDeleteUid = null;
  document.getElementById('confirmModal')?.classList.remove('open');
}

async function confirmDeletePunch() {
  const uid = state.pendingDeleteUid;
  closeDeleteConfirm();
  if (!uid) return;

  const idx = state.punches.findIndex(p => p.uid === uid);
  if (idx === -1) return;
  const [removed] = state.punches.splice(idx, 1);

  const wasQueued = state.queue.some(q => q.uid === uid);
  state.queue = state.queue.filter(q => q.uid !== uid);
  if (!wasQueued) {
    state.deleteQueue.push({
      id: removed.id,
      date: removed.date,
      action: removed.action,
      time: removed.time
    });
  }

  saveCache();
  renderAll(false);
  updateNetworkDot();
  showToast(`Deleted ${removed.id} (${removed.action})`);

  if (!wasQueued && navigator.onLine && hasValidApiUrl()) {
    try {
      const ok = await postToSheet({ action: 'deletePunch', payload: removed });
      if (ok) {
        state.deleteQueue = state.deleteQueue.filter(d => !isSamePunchRecord(d, removed));
        saveCache();
        updateNetworkDot();
      }
    } catch (_) {
      showToast('Delete queued for cloud sync.');
    }
  }
}

/* =========================================================================
   7. UI RENDERING (HOME KPIs, TABLES & ATTENDANCE FEED)
   ========================================================================= */
const FILTER_TITLES = {
  'all': 'All Employees',
  'salary': 'Salary Staff',
  'daily': 'Daily Wager',
  'working:all': 'Clock In (All)',
  'working:salary': 'Clock In — Salary',
  'working:daily': 'Clock In — Daily Wager',
  'out:all': 'Clock Out (All)',
  'out:salary': 'Clock Out — Salary',
  'out:daily': 'Clock Out — Daily Wager',
  'absent:all': 'Absent (All)',
  'absent:salary': 'Absent — Salary',
  'absent:daily': 'Absent — Daily Wager',
  'break:all': 'Lunch Break (All)',
  'break:on': 'On Break',
  'break:ret': 'Break Returned'
};

function getActionBadgeClass(action) {
  const base = getBaseAction(action);
  if (base === 'Clock In') return 'working';
  if (base === 'Clock Out') return 'out';
  if (base === 'Break') return 'break';
  if (base === 'Break Out') return 'return';
  if (base === 'Gate Out') return 'gateout';
  if (base === 'Gate In') return 'gatein';
  return 'absent';
}

function renderActionCell(action) {
  const cls = getActionBadgeClass(action);
  const m = String(action || '').match(/^Gate Out\s*\((.+)\)$/i);
  if (m) {
    return `<span class="badge ${cls}"><span class="badge-dot"></span>Gate Out</span><div class="gate-reason-sub">${esc(m[1].trim())}</div>`;
  }
  return `<span class="badge ${cls}"><span class="badge-dot"></span>${esc(action)}</span>`;
}

function renderAll(animate = false) {
  const todayLabel = formatDateLabel(getTodayIso());
  const yesterdayLabel = formatDateLabel(getYesterdayIso());
  document.getElementById('todayDatePill').textContent = todayLabel;

  const enriched = state.staff.map(emp => ({
    emp,
    day: computeEmpDayState(emp, todayLabel, yesterdayLabel)
  }));

  const salary = enriched.filter(x => x.emp.payType === 'salary');
  const daily = enriched.filter(x => x.emp.payType === 'daily');
  const working = enriched.filter(x => x.day.hasClockIn && !x.day.hasClockOut);
  const out = enriched.filter(x => x.day.hasClockOut);
  const absent = enriched.filter(x => !x.day.hasClockIn);
  const brkAll = enriched.filter(x => x.day.hasBreakToday);
  const brkOn = enriched.filter(x => x.day.breakOpen);
  const brkRet = enriched.filter(x => x.day.hasBreakToday && !x.day.breakOpen);

  const todayPunches = state.punches.filter(p => normalizeDateKey(p.date) === todayLabel);
  const vals = {
    cAll: enriched.length,
    cSalary: salary.length,
    cDaily: daily.length,
    cWorking: working.length,
    cWorkS: working.filter(x => x.emp.payType === 'salary').length,
    cWorkD: working.filter(x => x.emp.payType === 'daily').length,
    cOut: out.length,
    cOutS: out.filter(x => x.emp.payType === 'salary').length,
    cOutD: out.filter(x => x.emp.payType === 'daily').length,
    cAbsent: absent.length,
    cAbsS: absent.filter(x => x.emp.payType === 'salary').length,
    cAbsD: absent.filter(x => x.emp.payType === 'daily').length,
    cBreak: brkAll.length,
    cBrkOn: brkOn.length,
    cBrkRet: brkRet.length,
    qClockIn: todayPunches.filter(p => getBaseAction(p.action) === 'Clock In').length,
    qClockOut: todayPunches.filter(p => getBaseAction(p.action) === 'Clock Out').length,
    qBreak: todayPunches.filter(p => getBaseAction(p.action) === 'Break').length,
    qBreakOut: todayPunches.filter(p => getBaseAction(p.action) === 'Break Out').length,
    qGateOut: todayPunches.filter(p => getBaseAction(p.action) === 'Gate Out').length,
    qGateIn: todayPunches.filter(p => getBaseAction(p.action) === 'Gate In').length
  };

  Object.entries(vals).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (animate) animateNumber(el, val);
    else el.textContent = val;
  });

  /* Filter & sort Home employee table strictly by numeric ID */
  const q = (document.getElementById('empSearch')?.value || '').trim().toLowerCase();
  let filtered = enriched.filter(({ emp, day }) => {
    if (state.filter === 'salary') return emp.payType === 'salary';
    if (state.filter === 'daily') return emp.payType === 'daily';
    if (state.filter === 'working:all') return day.hasClockIn && !day.hasClockOut;
    if (state.filter === 'working:salary') return day.hasClockIn && !day.hasClockOut && emp.payType === 'salary';
    if (state.filter === 'working:daily') return day.hasClockIn && !day.hasClockOut && emp.payType === 'daily';
    if (state.filter === 'out:all') return day.hasClockOut;
    if (state.filter === 'out:salary') return day.hasClockOut && emp.payType === 'salary';
    if (state.filter === 'out:daily') return day.hasClockOut && emp.payType === 'daily';
    if (state.filter === 'absent:all') return !day.hasClockIn;
    if (state.filter === 'absent:salary') return !day.hasClockIn && emp.payType === 'salary';
    if (state.filter === 'absent:daily') return !day.hasClockIn && emp.payType === 'daily';
    if (state.filter === 'break:all') return day.hasBreakToday;
    if (state.filter === 'break:on') return day.breakOpen;
    if (state.filter === 'break:ret') return day.hasBreakToday && !day.breakOpen;
    return true;
  });

  if (q) {
    filtered = filtered.filter(({ emp }) =>
      emp.id.toLowerCase().includes(q) ||
      emp.name.toLowerCase().includes(q) ||
      emp.dept.toLowerCase().includes(q)
    );
  }
  filtered.sort((a, b) => numericEmpId(a.emp.id) - numericEmpId(b.emp.id));

  document.getElementById('listTitle').textContent = FILTER_TITLES[state.filter] || 'All Employees';
  document.getElementById('listCount').textContent = filtered.length;

  const empBody = document.getElementById('empTableBody');
  empBody.innerHTML = filtered.length
    ? filtered.map(({ emp, day }) => `
      <tr>
        <td style="text-align:center;white-space:nowrap;"><span class="emp-id-pill">${esc(emp.id)}</span></td>
        <td>
          <div class="t-emp-name">${esc(emp.name)}${day.isOvernight && !day.hasClockOut ? '<span class="overnight-tag">Overnight</span>' : ''}</div>
          <div class="t-emp-sub">${esc(emp.dept)}</div>
        </td>
        <td>${renderActionCell(day.lastAction)}</td>
        <td style="font-variant-numeric:tabular-nums;font-weight:600;color:var(--muted);white-space:nowrap;">${esc(day.lastTime)}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px;">No matching employees</td></tr>';

  /* Render Daily Punches feed */
  const pq = (document.getElementById('punchSearch')?.value || '').trim().toLowerCase();
  const visiblePunches = todayPunches
    .filter(p => !pq ||
      p.id.toLowerCase().includes(pq) ||
      p.name.toLowerCase().includes(pq) ||
      p.dept.toLowerCase().includes(pq) ||
      p.action.toLowerCase().includes(pq)
    )
    .sort((a, b) => parseTimeToMinutes(b.time) - parseTimeToMinutes(a.time));

  document.getElementById('punchCount').textContent = visiblePunches.length;
  const feedBody = document.getElementById('feedTableBody');
  feedBody.innerHTML = visiblePunches.length
    ? visiblePunches.map(p => `
      <tr>
        <td>
          <div class="t-emp-name">${esc(p.name)}${p.pending ? '<span class="queued-tag">Queued</span>' : ''}</div>
          <div class="t-emp-sub">${esc(p.id)} &bull; ${esc(p.dept)}</div>
        </td>
        <td>${renderActionCell(p.action)}</td>
        <td style="font-variant-numeric:tabular-nums;color:var(--muted);font-weight:600;white-space:nowrap;">${esc(p.time)}</td>
        <td style="text-align:center;">
          <button type="button" class="feed-del" data-uid="${esc(p.uid)}" aria-label="Delete">&times;</button>
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px;">No punches recorded today</td></tr>';
}

/* =========================================================================
   8. QR CAMERA SCANNER
   ========================================================================= */
async function stopScanner() {
  state.isScanning = false;
  if (state.html5Qr) {
    try {
      if (state.html5Qr.isScanning) await state.html5Qr.stop();
      state.html5Qr.clear();
    } catch (_) {}
    state.html5Qr = null;
  }
  document.getElementById('cameraBox')?.classList.remove('open');
}

async function startScanner(actionLabel) {
  await stopScanner();
  if (typeof Html5Qrcode === 'undefined') {
    showScanBanner('Scanner library unavailable offline. Use manual ID.', '', true);
    return;
  }
  document.getElementById('cameraBox')?.classList.add('open');
  document.getElementById('camText').textContent = `Scanning: ${actionLabel}`;
  playBeep('open');

  try {
    state.html5Qr = new Html5Qrcode('qr-reader', {
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    });
    state.isScanning = true;
    await state.html5Qr.start(
      { facingMode: 'environment' },
      {
        fps: 15,
        qrbox: (vw, vh) => ({
          width: Math.min(280, Math.floor(vw * 0.85)),
          height: Math.min(200, Math.floor(vh * 0.8))
        })
      },
      decodedText => {
        if (!state.isScanning) return;
        const normId = normalizeEmpId(decodedText);
        const now = Date.now();
        if (state.lastScan.id === normId && now - state.lastScan.at < CONFIG.SCAN_COOLDOWN_MS) return;
        state.lastScan = { id: normId, at: now };
        playBeep('scan');
        markPunch(normId, { action: actionLabel, notes: 'QR Scan' });
        stopScanner();
      },
      () => {}
    );
  } catch (_) {
    await stopScanner();
    showScanBanner('Camera unavailable. Use manual ID entry.', '', true);
  }
}

/* =========================================================================
   9. UI INTERACTIONS, THEME, SCALE & PULL-TO-REFRESH
   ========================================================================= */
function openManualMeta(actionLabel) {
  const meta = document.getElementById('manualMeta');
  const sel = document.getElementById('manualActionSelect');
  const dInp = document.getElementById('manualDate');
  const tInp = document.getElementById('manualTime');
  if (!meta) return;
  if (sel && actionLabel) sel.value = actionLabel;
  if (dInp && !dInp.value) dInp.value = getTodayIso();
  if (tInp && !tInp.value) tInp.value = getNowTime24();
  meta.classList.add('open');
}

function closeManualMeta() {
  document.getElementById('manualMeta')?.classList.remove('open');
}

function syncThemeIcon() {
  const icon = document.getElementById('themeIcon');
  if (!icon) return;
  const isDark = document.documentElement.classList.contains('dark');
  icon.innerHTML = isDark
    ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
}

function applyScale(val) {
  state.uiScale = Math.min(1.25, Math.max(0.85, val));
  document.documentElement.style.setProperty('--ui-scale', state.uiScale.toFixed(2));
  const pct = document.getElementById('sizePercent');
  if (pct) pct.textContent = `${Math.round(state.uiScale * 100)}%`;
  try { localStorage.setItem(CONFIG.STORAGE_KEYS.SCALE, String(state.uiScale)); } catch (_) {}
}

function setFilter(next) {
  state.filter = (state.filter === next && next !== 'all') ? 'all' : next;
  document.querySelectorAll('.kpi-simple').forEach(el => el.classList.toggle('active', el.dataset.kpi === state.filter));
  document.querySelectorAll('.kpi-split-card').forEach(el => el.classList.toggle('active', state.filter.startsWith(el.dataset.kpi + ':')));
  document.querySelectorAll('.split-btn').forEach(el => el.classList.toggle('active', el.dataset.filter === state.filter));
  document.querySelectorAll('.break-summary, .break-seg-btn').forEach(el => el.classList.toggle('active', el.dataset.filter === state.filter));
  renderAll(false);
}

function initPullToRefresh() {
  const wrap = document.querySelector('.pages-wrap');
  const indicator = document.getElementById('ptrIndicator');
  const spinner = document.getElementById('ptrSpinner');
  const text = document.getElementById('ptrText');
  if (!wrap || !indicator || !spinner || !text) return;

  let startY = 0, pulling = false, refreshing = false;
  const threshold = 58;
  const activePage = () => document.querySelector('.page.active');

  wrap.addEventListener('touchstart', e => {
    if (refreshing) return;
    const p = activePage();
    if (p && p.scrollTop <= 0) { startY = e.touches[0].clientY; pulling = true; }
  }, { passive: true });

  wrap.addEventListener('touchmove', e => {
    if (!pulling || refreshing) return;
    const diff = e.touches[0].clientY - startY;
    if (diff > 0) {
      const dist = Math.min(diff * 0.55, 76);
      indicator.style.height = `${dist}px`;
      indicator.classList.add('visible');
      spinner.style.transform = `rotate(${dist * 4}deg)`;
      text.textContent = dist >= threshold ? 'Release to sync' : 'Pull down to refresh';
    }
  }, { passive: true });

  wrap.addEventListener('touchend', async e => {
    if (!pulling || refreshing) return;
    pulling = false;
    const dist = (e.changedTouches[0].clientY - startY) * 0.55;
    if (dist >= threshold) {
      refreshing = true;
      indicator.style.height = '44px';
      indicator.classList.add('refreshing');
      text.textContent = 'Syncing...';
      await flushQueues();
      await fetchSheetData();
      indicator.style.height = '0px';
      indicator.classList.remove('visible', 'refreshing');
      refreshing = false;
      showToast('Synced with Google Sheets');
    } else {
      indicator.style.height = '0px';
      indicator.classList.remove('visible');
    }
  });
}

function bindEvents() {
  /* Bottom navigation tabs */
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === btn.dataset.page));
      if (btn.dataset.page !== 'pageAttendance') stopScanner();
    });
  });

  /* Home KPI filters */
  document.querySelectorAll('.kpi-simple').forEach(btn => btn.addEventListener('click', () => setFilter(btn.dataset.kpi)));
  document.querySelectorAll('[data-filter]').forEach(el => el.addEventListener('click', () => setFilter(el.dataset.filter)));

  /* Search inputs */
  const bindSearch = (inpId, clrId) => {
    const inp = document.getElementById(inpId);
    const clr = document.getElementById(clrId);
    if (!inp || !clr) return;
    inp.addEventListener('input', () => { clr.classList.toggle('show', inp.value.length > 0); renderAll(false); });
    clr.addEventListener('click', () => { inp.value = ''; clr.classList.remove('show'); renderAll(false); });
  };
  bindSearch('empSearch', 'empSearchClear');
  bindSearch('punchSearch', 'punchSearchClear');

  /* Gate Out sub-tabs (Factory Work / Personal Work) */
  document.querySelectorAll('.gate-sub-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.gate-sub-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.gateOutReason = btn.dataset.reason;
      if (state.isScanning && state.selectedAction === 'Gate Out') {
        document.getElementById('camText').textContent = `Scanning: Gate Out (${state.gateOutReason})`;
      }
    });
  });

  /* Action cards: Single tap toggles QR camera, Long press (450ms) opens manual dropdown */
  document.querySelectorAll('.act-card').forEach(card => {
    let pressTimer = null;
    let didLongPress = false;

    const startPress = () => {
      didLongPress = false;
      pressTimer = setTimeout(() => {
        didLongPress = true;
        state.selectedAction = card.dataset.action;
        document.querySelectorAll('.act-card').forEach(c => c.classList.toggle('active', c === card));
        document.getElementById('gateOutSub')?.classList.toggle('open', state.selectedAction === 'Gate Out');
        const label = state.selectedAction === 'Gate Out' ? `Gate Out (${state.gateOutReason})` : state.selectedAction;
        openManualMeta(label);
        playBeep('open');
        showToast(`Manual mode: ${label}`);
      }, 450);
    };

    const cancelPress = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
    card.addEventListener('pointerdown', startPress);
    card.addEventListener('pointerup', cancelPress);
    card.addEventListener('pointerleave', cancelPress);
    card.addEventListener('pointercancel', cancelPress);
    card.addEventListener('contextmenu', e => e.preventDefault());

    card.addEventListener('click', () => {
      if (didLongPress) { didLongPress = false; return; }
      const action = card.dataset.action;
      const alreadySame = state.isScanning && state.selectedAction === action;
      state.selectedAction = action;
      document.querySelectorAll('.act-card').forEach(c => c.classList.toggle('active', c === card));
      document.getElementById('gateOutSub')?.classList.toggle('open', action === 'Gate Out');
      if (alreadySame) {
        stopScanner();
        showToast('Scanner closed');
      } else {
        const label = action === 'Gate Out' ? `Gate Out (${state.gateOutReason})` : action;
        startScanner(label);
      }
    });
  });

  document.getElementById('stopBtn')?.addEventListener('click', stopScanner);

  /* Manual ID input & clear button */
  const manualId = document.getElementById('manualId');
  const manualClear = document.getElementById('manualClearBtn');
  if (manualId && manualClear) {
    manualId.addEventListener('input', () => {
      const hasVal = manualId.value.trim().length > 0;
      manualClear.classList.toggle('show', manualId.value.length > 0);
      if (hasVal) {
        const label = state.selectedAction === 'Gate Out' ? `Gate Out (${state.gateOutReason})` : state.selectedAction;
        openManualMeta(label);
      } else {
        closeManualMeta();
      }
    });
    manualClear.addEventListener('click', () => {
      manualId.value = '';
      manualClear.classList.remove('show');
      closeManualMeta();
      manualId.focus();
    });
    manualId.addEventListener('keydown', e => {
      if (e.key === 'Enter') submitManualEntry();
    });
  }

  function submitManualEntry() {
    const metaOpen = document.getElementById('manualMeta')?.classList.contains('open');
    const action = metaOpen ? document.getElementById('manualActionSelect')?.value : null;
    const dateVal = metaOpen ? document.getElementById('manualDate')?.value : null;
    const timeVal = metaOpen ? document.getElementById('manualTime')?.value : null;
    markPunch(manualId?.value, {
      action,
      date: dateVal ? formatDateLabel(dateVal) : undefined,
      time: timeVal ? formatTime24To12(timeVal) : undefined,
      notes: 'Manual Entry'
    });
  }
  document.getElementById('manualMarkBtn')?.addEventListener('click', submitManualEntry);

  /* Delete punch modal */
  document.getElementById('feedTableBody')?.addEventListener('click', e => {
    const btn = e.target.closest('.feed-del');
    if (btn) openDeleteConfirm(btn.dataset.uid);
  });
  document.getElementById('confirmCancel')?.addEventListener('click', closeDeleteConfirm);
  document.getElementById('confirmBackdrop')?.addEventListener('click', closeDeleteConfirm);
  document.getElementById('confirmDelete')?.addEventListener('click', confirmDeletePunch);

  /* Header Cloud Sync & Theme toggle */
  document.getElementById('syncBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('syncBtn');
    btn.classList.add('spinning');
    await flushQueues();
    await fetchSheetData();
    btn.classList.remove('spinning');
    showToast('Synced with Google Sheets');
  });

  document.getElementById('themeBtn')?.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem(CONFIG.STORAGE_KEYS.THEME, isDark ? 'dark' : 'light'); } catch (_) {}
    syncThemeIcon();
  });

  /* Settings Drawer & App Size */
  const drawer = document.getElementById('drawer');
  document.getElementById('menuBtn')?.addEventListener('click', () => drawer.classList.add('open'));
  document.getElementById('drawerBg')?.addEventListener('click', () => drawer.classList.remove('open'));
  document.getElementById('drawerClose')?.addEventListener('click', () => drawer.classList.remove('open'));
  document.getElementById('sizeMinus')?.addEventListener('click', () => applyScale(state.uiScale - 0.05));
  document.getElementById('sizePlus')?.addEventListener('click', () => applyScale(state.uiScale + 0.05));
  document.getElementById('sizeReset')?.addEventListener('click', () => { applyScale(1.00); showToast('Reset to 100%'); });

  /* Connectivity listeners */
  window.addEventListener('online', async () => {
    updateNetworkDot();
    await flushQueues();
    await fetchSheetData();
  });
  window.addEventListener('offline', updateNetworkDot);
}

/* =========================================================================
   10. APPLICATION BOOTSTRAP
   ========================================================================= */
(async function init() {
  try {
    if (localStorage.getItem(CONFIG.STORAGE_KEYS.THEME) === 'dark') {
      document.documentElement.classList.add('dark');
    }
    const savedScale = parseFloat(localStorage.getItem(CONFIG.STORAGE_KEYS.SCALE) || '1');
    if (!Number.isNaN(savedScale)) state.uiScale = savedScale;
  } catch (_) {}

  applyScale(state.uiScale);
  syncThemeIcon();
  loadCache();
  updateNetworkDot();
  bindEvents();
  initPullToRefresh();
  renderAll(true);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  await flushQueues();
  await fetchSheetData();

  /* Periodically check for 09:00 AM auto-close cutoff */
  setInterval(enforceOvernightAutoClose, 60 * 1000);
})();
