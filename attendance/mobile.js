'use strict';

/* =========================================================================
   1. CONFIGURATION & GOOGLE APPS SCRIPT API ENDPOINT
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
  SCAN_COOLDOWN_MS: 2000,  // 2000ms debounce, reset whenever camera closes/reopens
  AUTO_CLOSE_HOUR: 9,      // Auto close overnight shifts at 09:00 AM
  AUTO_CLOSE_TIME_LABEL: '09:00 AM'
};

const ACTION_COLORS = {
  'Clock In': '#16a34a',
  'Clock Out': '#2563eb',
  'Break': '#d97706',
  'Break Out': '#7c3aed',
  'Gate Out': '#e11d48',
  'Gate In': '#0d9488'
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE_ORDER = ['pageHome', 'pageAttendance', 'pageHistory'];

const state = {
  staff: [],
  punches: [],
  queue: [],
  deleteQueue: [],
  filter: 'all',
  selectedAction: 'Clock In',
  gateOutReason: '',
  html5Qr: null,
  isScanning: false,
  isSyncing: false,
  lastScan: { id: '', at: 0 },
  audioCtx: null,
  pendingDeleteUid: null,
  uiScale: 1.00
};

/* =========================================================================
   2. GENERAL HELPERS, FORMATTERS & SOUND ENGINE (Airy Whisper Click)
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
  if (/^EMP-?\d+$/.test(clean)) return `EMP-${clean.replace(/^EMP-?/, '').padStart(3, '0')}`;
  return clean;
}

function parseManualIds(raw) {
  return String(raw || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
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

function syncManualDateDisplay() {
  const dInp = document.getElementById('manualDate');
  const disp = document.getElementById('manualDateDisplay');
  if (!dInp || !disp) return;
  const iso = dInp.value || getTodayIso();
  const [y, m, d] = iso.split('-');
  const mi = parseInt(m, 10) - 1;
  disp.textContent = (y && mi >= 0 && mi <= 11 && d) ? `${String(d).padStart(2, '0')}-${MONTHS[mi]}-${y}` : iso;
}

function normalizeDateKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s)) {
    const [y, m, d] = s.split(/[-/]/);
    const mi = parseInt(m, 10) - 1;
    if (mi >= 0 && mi < 12) return `${String(d).padStart(2, '0')} ${MONTHS[mi]} ${y}`;
  }
  const m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})$/);
  if (m) return `${m[1].padStart(2, '0')} ${m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()} ${m[3]}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const mi = parseInt(dmy[2], 10) - 1;
    if (mi >= 0 && mi < 12) return `${dmy[1].padStart(2, '0')} ${MONTHS[mi]} ${dmy[3]}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  return s;
}

function formatTime24To12(hhmm) {
  if (!hhmm) return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return hhmm;
  return `${String(h % 12 || 12).padStart(2, '0')}:${mStr || '00'} ${h >= 12 ? 'PM' : 'AM'}`;
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return 0;
  let hh = parseInt(m[1], 10);
  const ap = m[3].toUpperCase();
  if (ap === 'PM' && hh !== 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  return hh * 60 + parseInt(m[2], 10);
}

function normalizePayType(raw) {
  const v = String(raw || '').trim().toLowerCase();
  return (v.includes('daily') || v.includes('wager') || v === 'dw' || v.includes('dihadi')) ? 'daily' : 'salary';
}

function getBaseAction(actionLabel) {
  const s = String(actionLabel || '').trim();
  return /^Gate Out/i.test(s) ? 'Gate Out' : s;
}

function hasValidApiUrl() {
  return Boolean(CONFIG.APPS_SCRIPT_URL) && !CONFIG.APPS_SCRIPT_URL.includes('REPLACE_WITH_YOUR_DEPLOYMENT_ID');
}

/* Soft Airy Whisper Click Sound + Success / Error / Scan Beeps */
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
    if (type === 'tap') {
      const bufSize = Math.floor(state.audioCtx.sampleRate * 0.01);
      const buf = state.audioCtx.createBuffer(1, bufSize, state.audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.2));
      const noise = state.audioCtx.createBufferSource();
      noise.buffer = buf;
      const filter = state.audioCtx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 3200;
      const gain = state.audioCtx.createGain();
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.01);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(state.audioCtx.destination);
      noise.start(now);
    } else if (type === 'open') tone(620, 0, 0.09, 0.10);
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

function animateNumber(el, target, duration = 420) {
  if (!el) return;
  const startTime = performance.now();
  function tick(now) {
    const p = Math.min((now - startTime) / duration, 1);
    el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = target;
  }
  requestAnimationFrame(tick);
}

/* =========================================================================
   3. LOCAL STORAGE CACHE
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
    state.staff = []; state.punches = []; state.queue = []; state.deleteQueue = [];
  }
}

/* =========================================================================
   4. ATTENDANCE RULES, OVERNIGHT SHIFTS & AUTO-CLOSE (09:00 AM)
   ========================================================================= */
function getActiveShiftPunchesFor(empId, todayLabel, yesterdayLabel) {
  const todayPunches = state.punches
    .filter(p => p.id === empId && normalizeDateKey(p.date) === todayLabel)
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const yestPunches = state.punches
    .filter(p => p.id === empId && normalizeDateKey(p.date) === yesterdayLabel)
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));

  const hasOpenOvernight = yestPunches.some(p => getBaseAction(p.action) === 'Clock In') &&
                           !yestPunches.some(p => getBaseAction(p.action) === 'Clock Out');
  return hasOpenOvernight
    ? { punches: [...yestPunches, ...todayPunches], isOvernight: true, shiftDate: yesterdayLabel }
    : { punches: todayPunches, isOvernight: false, shiftDate: todayLabel };
}

async function enforceOvernightAutoClose() {
  if (new Date().getHours() < CONFIG.AUTO_CLOSE_HOUR || state.isSyncing) return;
  const todayLabel = formatDateLabel(getTodayIso());
  const yesterdayLabel = formatDateLabel(getYesterdayIso());
  let autoClosedCount = 0;

  for (const emp of state.staff) {
    const yestPunches = state.punches.filter(p => normalizeEmpId(p.id) === normalizeEmpId(emp.id) && normalizeDateKey(p.date) === yesterdayLabel);
    const todayPunches = state.punches.filter(p => normalizeEmpId(p.id) === normalizeEmpId(emp.id) && normalizeDateKey(p.date) === todayLabel);
    if (
      yestPunches.some(p => getBaseAction(p.action) === 'Clock In') &&
      !yestPunches.some(p => getBaseAction(p.action) === 'Clock Out') &&
      !todayPunches.some(p => getBaseAction(p.action) === 'Clock Out')
    ) {
      const autoPunch = {
        uid: `${emp.id}-autoclose-${todayLabel.replace(/\s+/g, '')}`,
        seq: Date.now() + autoClosedCount,
        id: emp.id, name: emp.name, dept: emp.dept,
        action: 'Clock Out', status: 'out', date: todayLabel,
        time: CONFIG.AUTO_CLOSE_TIME_LABEL,
        mode: navigator.onLine ? 'Online' : 'Offline',
        notes: 'Auto Clock Out (09:00 AM cutoff)', pending: !navigator.onLine
      };
      state.punches.unshift(autoPunch);
      autoClosedCount++;
      if (navigator.onLine && hasValidApiUrl()) {
        postToSheet({ action: 'punch', payload: autoPunch }).catch(() => {
          autoPunch.pending = true; state.queue.push(autoPunch); saveCache();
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

function computeEmpDayState(emp, todayLabel, yesterdayLabel) {
  const shift = getActiveShiftPunchesFor(emp.id, todayLabel, yesterdayLabel);
  let hasClockIn = false, hasClockOut = false, breakOpen = false, gateOpen = false;
  let hasBreakToday = false, breakState = null, lastAction = 'Absent', lastTime = '--', status = 'absent';

  for (const p of shift.punches) {
    const base = getBaseAction(p.action);
    lastAction = p.action; lastTime = p.time || '--';
    if (base === 'Clock In') { hasClockIn = true; status = 'working'; }
    else if (base === 'Clock Out') { hasClockOut = true; breakOpen = false; gateOpen = false; status = 'out'; }
    else if (base === 'Break') { breakOpen = true; hasBreakToday = true; breakState = 'on'; status = 'break'; }
    else if (base === 'Break Out') { breakOpen = false; breakState = 'ret'; status = gateOpen ? 'gateout' : 'break'; }
    else if (base === 'Gate Out') { gateOpen = true; status = 'gateout'; }
    else if (base === 'Gate In') { gateOpen = false; status = breakOpen ? 'break' : 'working'; }
  }
  return { empPunches: shift.punches, isOvernight: shift.isOvernight, shiftDate: shift.shiftDate, hasClockIn, hasClockOut, breakOpen, gateOpen, hasBreakToday, breakState, lastAction, lastTime, status };
}

function validatePunch(emp, actionLabel, todayLabel, yesterdayLabel) {
  if (!emp) return { ok: false, reason: 'Employee not found in master staff list.' };
  if (String(emp.status || 'Active').toLowerCase() === 'inactive') return { ok: false, reason: `${emp.id} is marked as Inactive.` };
  const baseAction = getBaseAction(actionLabel);
  if (normalizePayType(emp.payType) === 'daily' && !CONFIG.DAILY_WAGER_ACTIONS.has(baseAction)) {
    return { ok: false, reason: 'Daily Wager staff: only Clock In and Clock Out are allowed.' };
  }
  const day = computeEmpDayState(emp, todayLabel, yesterdayLabel);
  switch (baseAction) {
    case 'Clock In':
      if (day.hasClockIn && !day.hasClockOut) return { ok: false, reason: 'Employee is already Clocked In.' };
      if (day.hasClockIn && day.hasClockOut && !day.isOvernight) return { ok: false, reason: 'Clock In is allowed only once per day.' };
      return { ok: true };
    case 'Clock Out':
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required first.' };
      if (day.hasClockOut) return { ok: false, reason: 'Employee has already Clocked Out.' };
      if (day.breakOpen) return { ok: false, reason: 'Complete Break Out before Clock Out.' };
      return { ok: true };
    case 'Break':
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required before starting a Break.' };
      if (day.hasClockOut) return { ok: false, reason: 'Cannot start a Break after Clock Out.' };
      if (day.gateOpen) return { ok: false, reason: 'Employee is currently Gate Out. Complete Gate In first.' };
      if (day.breakOpen) return { ok: false, reason: 'Break is already open. Complete Break Out first.' };
      return { ok: true };
    case 'Break Out':
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required first.' };
      if (!day.breakOpen) return { ok: false, reason: 'Break Out is only allowed when Break is open.' };
      return { ok: true };
    case 'Gate Out':
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required before Gate Out.' };
      if (day.hasClockOut) return { ok: false, reason: 'Cannot mark Gate Out after Clock Out.' };
      if (day.gateOpen) return { ok: false, reason: 'Gate Out is already open. Complete Gate In first.' };
      return { ok: true };
    case 'Gate In':
      if (!day.hasClockIn) return { ok: false, reason: 'Clock In is required first.' };
      if (!day.gateOpen) return { ok: false, reason: 'Gate In is only allowed when Gate Out is open.' };
      return { ok: true };
    default:
      return { ok: false, reason: 'Invalid attendance action.' };
  }
}

/* =========================================================================
   5. GOOGLE SHEETS SYNC & OFFLINE QUEUES
   ========================================================================= */
function updateNetworkDot() {
  const wrap = document.getElementById('netDotWrap');
  if (!wrap) return;
  const pendingTotal = state.queue.length + state.deleteQueue.length;
  wrap.classList.remove('offline', 'syncing');
  if (state.isSyncing) { wrap.classList.add('syncing'); wrap.title = 'Syncing...'; }
  else if (!navigator.onLine) { wrap.classList.add('offline'); wrap.title = pendingTotal ? `Offline (${pendingTotal} queued)` : 'Offline'; }
  else wrap.title = pendingTotal ? `Online (${pendingTotal} pending sync)` : 'Online';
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
  const status = base === 'Clock Out' ? 'out' : base === 'Gate Out' ? 'gateout' : base === 'Gate In' ? 'gatein' : base === 'Break' ? 'break' : base === 'Break Out' ? 'return' : 'working';
  const date = normalizeDateKey(row.date || row['Date'] || formatDateLabel(getTodayIso()));
  const time = String(row.time || row['Timestamp'] || '').trim();
  return {
    uid: row.uid || `${id}|${date}|${action}|${time}|${idx}`,
    seq: Number(row.seq || idx + 1),
    id, name: String(row.name || row['Employee Name'] || id).trim(),
    dept: String(row.dept || row['Department / Section'] || 'General').trim(),
    action, status, date, time,
    mode: String(row.mode || row['Device / Mode'] || 'Online').trim(),
    notes: String(row.notes || row['Notes / Remarks'] || '').trim(),
    pending: Boolean(row.pending)
  };
}

function isSamePunchRecord(a, b) {
  return normalizeEmpId(a.id) === normalizeEmpId(b.id) &&
         normalizeDateKey(a.date) === normalizeDateKey(b.date) &&
         String(a.action || '').trim().toLowerCase() === String(b.action || '').trim().toLowerCase() &&
         String(a.time || '').trim().toLowerCase() === String(b.time || '').trim().toLowerCase();
}

async function fetchSheetData() {
  if (!hasValidApiUrl() || !navigator.onLine) { updateNetworkDot(); return; }
  state.isSyncing = true; updateNetworkDot();
  try {
    const todayLabel = formatDateLabel(getTodayIso());
    const yesterdayLabel = formatDateLabel(getYesterdayIso());
    const res = await fetch(`${CONFIG.APPS_SCRIPT_URL}?action=bootstrap&_=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.employees)) state.staff = data.employees.map(normalizeStaffRow).filter(e => e.id);
    if (Array.isArray(data.attendance)) {
      const serverPunches = data.attendance
        .map((r, i) => normalizePunchRow(r, i))
        .filter(p => p.date === todayLabel || p.date === yesterdayLabel)
        .filter(p => !state.deleteQueue.some(d => isSamePunchRecord(d, p)));
      const pendingPunches = state.queue.map((q, i) => normalizePunchRow({ ...q, pending: true }, 100000 + i));
      state.punches = [...pendingPunches, ...serverPunches];
    }
    await enforceOvernightAutoClose();
    saveCache(); renderAll(true);
  } catch (err) {
    console.error('Sheet fetch error:', err);
    showToast('Cloud sync failed. Using cached data.');
  } finally {
    state.isSyncing = false; updateNetworkDot();
  }
}

async function postToSheet(body) {
  if (!hasValidApiUrl()) return false;
  const cloned = JSON.parse(JSON.stringify(body));
  if (cloned?.payload?.date) {
    const m = normalizeDateKey(cloned.payload.date).match(/^(\d{2}) ([A-Za-z]{3}) (\d{4})$/);
    if (m) cloned.payload.date = `${m[1]}-${m[2]}-${m[3]}`;
  }
  const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(cloned)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json().catch(() => ({ ok: true }));
  return json.status !== 'error' && json.ok !== false;
}

async function flushQueues() {
  if (!navigator.onLine || state.isSyncing || (!state.queue.length && !state.deleteQueue.length)) return;
  state.isSyncing = true; updateNetworkDot();
  const remDel = [];
  for (const d of state.deleteQueue) {
    try { if (!(await postToSheet({ action: 'deletePunch', payload: d }))) remDel.push(d); } catch (_) { remDel.push(d); }
  }
  state.deleteQueue = remDel;
  const remQ = [];
  for (const q of state.queue) {
    try { if (!(await postToSheet({ action: 'punch', payload: q }))) remQ.push(q); } catch (_) { remQ.push(q); }
  }
  state.queue = remQ;
  state.punches = state.punches.map(p => ({ ...p, pending: state.queue.some(q => q.uid === p.uid) }));
  saveCache(); state.isSyncing = false; updateNetworkDot(); renderAll(false);
}

/* =========================================================================
   6. MARK & DELETE ATTENDANCE (Supports Single & Multiple Manual IDs)
   ========================================================================= */
async function markPunch(rawInput, opts = {}) {
  const ids = parseManualIds(rawInput);
  if (!ids.length) {
    playBeep('error');
    showScanBanner('Please enter a valid employee ID.', '', true);
    return;
  }

  if (!opts.action && state.selectedAction === 'Gate Out' && !state.gateOutReason) {
    playBeep('error');
    showScanBanner('Please select Factory Work or Personal Work first.', '', true);
    showToast('Select Gate Out reason first');
    return;
  }

  const todayLabel = formatDateLabel(getTodayIso());
  const yesterdayLabel = formatDateLabel(getYesterdayIso());
  const chosenAction = opts.action || (state.selectedAction === 'Gate Out' ? `Gate Out (${state.gateOutReason})` : state.selectedAction);
  const time = opts.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const punchDate = opts.date ? normalizeDateKey(opts.date) : todayLabel;
  const uniqueIds = [...new Set(ids.map(normalizeEmpId))];

  let markedCount = 0;
  let lastName = '';
  let lastError = '';

  for (const id of uniqueIds) {
    const emp = state.staff.find(e => e.id === id);
    const check = validatePunch(emp, chosenAction, todayLabel, yesterdayLabel);
    if (!check.ok) { lastError = `${id}: ${check.reason}`; continue; }

    const base = getBaseAction(chosenAction);
    const status = base === 'Clock Out' ? 'out' : base === 'Gate Out' ? 'gateout' : base === 'Gate In' ? 'gatein' : base === 'Break' ? 'break' : base === 'Break Out' ? 'return' : 'working';
    const punch = {
      uid: `${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      seq: Date.now() + markedCount,
      id, name: emp.name, dept: emp.dept, action: chosenAction, status,
      date: punchDate, time, mode: navigator.onLine ? 'Online' : 'Offline',
      notes: opts.notes || '', pending: !navigator.onLine
    };

    state.punches.unshift(punch);
    if (!navigator.onLine) state.queue.push(punch);
    markedCount++; lastName = emp.name;

    if (navigator.onLine && hasValidApiUrl()) {
      postToSheet({ action: 'punch', payload: punch }).catch(() => {
        punch.pending = true; state.queue.push(punch); saveCache(); updateNetworkDot();
      });
    }
  }

  if (!markedCount) {
    playBeep('error');
    showScanBanner(lastError || 'Employee not found.', '', true);
    showToast(lastError || 'Employee not found.');
    return;
  }

  const manualInput = document.getElementById('manualId');
  if (manualInput) manualInput.value = '';
  document.getElementById('manualClearBtn')?.classList.remove('show');
  updateEmpPreview('');
  saveCache(); renderAll(false); updateNetworkDot();
  playBeep('success');
  showScanBanner(markedCount === 1 ? `${lastName} — ${chosenAction}` : `${markedCount} employees — ${chosenAction}`, time, false);
  if (lastError) showToast(`Skipped: ${lastError}`);
}

function openDeleteConfirm(uid) {
  const entry = state.punches.find(p => p.uid === uid);
  if (!entry) return;
  state.pendingDeleteUid = uid;
  document.getElementById('confirmMsg').textContent = `Delete ${entry.action} punch for ${entry.name} (${entry.id}) at ${entry.time}?`;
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
  if (!wasQueued) state.deleteQueue.push({ id: removed.id, date: removed.date, action: removed.action, time: removed.time });
  saveCache(); renderAll(false); updateNetworkDot();
  showToast(`Deleted ${removed.id} (${removed.action})`);
  if (!wasQueued && navigator.onLine && hasValidApiUrl()) {
    try {
      if (await postToSheet({ action: 'deletePunch', payload: removed })) {
        state.deleteQueue = state.deleteQueue.filter(d => !isSamePunchRecord(d, removed));
        saveCache(); updateNetworkDot();
      }
    } catch (_) { showToast('Delete queued for cloud sync.'); }
  }
}

/* =========================================================================
   7. UI RENDERING (KPIs, EMPLOYEE TABLE, HISTORY FEED & LIVE PREVIEW)
   ========================================================================= */
const FILTER_TITLES = {
  'all': 'All Employees', 'salary': 'Salary Staff', 'daily': 'Daily Wager',
  'working:all': 'Clock In (All)', 'working:salary': 'Clock In — Salary', 'working:daily': 'Clock In — Daily Wager',
  'out:all': 'Clock Out (All)', 'out:salary': 'Clock Out — Salary', 'out:daily': 'Clock Out — Daily Wager',
  'absent:all': 'Absent (All)', 'absent:salary': 'Absent — Salary', 'absent:daily': 'Absent — Daily Wager',
  'break:all': 'Lunch Break (All)', 'break:on': 'On Break', 'break:ret': 'Break Returned'
};

function getActionBadgeClass(action) {
  const b = getBaseAction(action);
  if (b === 'Clock In') return 'working';
  if (b === 'Clock Out') return 'out';
  if (b === 'Break') return 'break';
  if (b === 'Break Out') return 'return';
  if (b === 'Gate Out') return 'gateout';
  if (b === 'Gate In') return 'gatein';
  return 'absent';
}

function renderActionCell(action) {
  const cls = getActionBadgeClass(action);
  const m = String(action || '').match(/^Gate Out\s*\((.+)\)$/i);
  return m
    ? `<span class="badge ${cls}"><span class="badge-dot"></span>Gate Out</span><div class="gate-reason-sub">${esc(m[1].trim())}</div>`
    : `<span class="badge ${cls}"><span class="badge-dot"></span>${esc(action)}</span>`;
}

function renderAll(animate = false) {
  const todayLabel = formatDateLabel(getTodayIso());
  const yesterdayLabel = formatDateLabel(getYesterdayIso());
  document.getElementById('todayDatePill').textContent = todayLabel;

  const enriched = state.staff.map(emp => ({ emp, day: computeEmpDayState(emp, todayLabel, yesterdayLabel) }));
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
    cAll: enriched.length, cSalary: salary.length, cDaily: daily.length,
    cWorking: working.length, cWorkS: working.filter(x => x.emp.payType === 'salary').length, cWorkD: working.filter(x => x.emp.payType === 'daily').length,
    cOut: out.length, cOutS: out.filter(x => x.emp.payType === 'salary').length, cOutD: out.filter(x => x.emp.payType === 'daily').length,
    cAbsent: absent.length, cAbsS: absent.filter(x => x.emp.payType === 'salary').length, cAbsD: absent.filter(x => x.emp.payType === 'daily').length,
    cBreak: brkAll.length, cBrkOn: brkOn.length, cBrkRet: brkRet.length,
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
    if (animate) animateNumber(el, val); else el.textContent = val;
  });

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
  if (q) filtered = filtered.filter(({ emp }) => emp.id.toLowerCase().includes(q) || emp.name.toLowerCase().includes(q) || emp.dept.toLowerCase().includes(q));
  filtered.sort((a, b) => numericEmpId(a.emp.id) - numericEmpId(b.emp.id));

  document.getElementById('listTitle').textContent = FILTER_TITLES[state.filter] || 'All Employees';
  document.getElementById('listCount').textContent = filtered.length;
  document.getElementById('empTableBody').innerHTML = filtered.length
    ? filtered.map(({ emp, day }) => `
      <tr>
        <td style="text-align:center;white-space:nowrap;"><span class="emp-id-pill">${esc(emp.id)}</span></td>
        <td><div class="t-emp-name">${esc(emp.name)}${day.isOvernight && !day.hasClockOut ? '<span class="overnight-tag">Overnight</span>' : ''}</div><div class="t-emp-sub">${esc(emp.dept)}</div></td>
        <td>${renderActionCell(day.lastAction)}</td>
        <td style="font-variant-numeric:tabular-nums;font-weight:600;color:var(--muted);white-space:nowrap;">${esc(day.lastTime)}</td>
      </tr>`).join('')
    : '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px;">No matching employees</td></tr>';

  const pq = (document.getElementById('punchSearch')?.value || '').trim().toLowerCase();
  const visiblePunches = todayPunches
    .filter(p => !pq || p.id.toLowerCase().includes(pq) || p.name.toLowerCase().includes(pq) || p.dept.toLowerCase().includes(pq) || p.action.toLowerCase().includes(pq))
    .sort((a, b) => parseTimeToMinutes(b.time) - parseTimeToMinutes(a.time));
  document.getElementById('punchCount').textContent = visiblePunches.length;
  document.getElementById('feedTableBody').innerHTML = visiblePunches.length
    ? visiblePunches.map(p => `
      <tr>
        <td><div class="t-emp-name">${esc(p.name)}${p.pending ? '<span class="queued-tag">Queued</span>' : ''}</div><div class="t-emp-sub">${esc(p.id)} &bull; ${esc(p.dept)}</div></td>
        <td>${renderActionCell(p.action)}</td>
        <td style="font-variant-numeric:tabular-nums;color:var(--muted);font-weight:600;white-space:nowrap;">${esc(p.time)}</td>
        <td style="text-align:center;"><button type="button" class="feed-del" data-uid="${esc(p.uid)}" aria-label="Delete">&times;</button></td>
      </tr>`).join('')
    : '<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:18px;">No punches recorded today</td></tr>';
}

function updateEmpPreview(rawId) {
  const card = document.getElementById('empPreviewCard');
  if (!card) return;
  const ids = parseManualIds(rawId);
  if (!ids.length) { card.classList.remove('show', 'error'); card.innerHTML = ''; return; }
  const todayLabel = formatDateLabel(getTodayIso()), yestLabel = formatDateLabel(getYesterdayIso());

  if (ids.length === 1) {
    const id = normalizeEmpId(ids[0]);
    const emp = state.staff.find(e => e.id === id);
    if (!emp) {
      card.classList.add('show', 'error');
      card.innerHTML = `<span style="font-size:12px;font-weight:700;">Employee not found (${esc(id)})</span>`;
      return;
    }
    const day = computeEmpDayState(emp, todayLabel, yestLabel);
    card.classList.remove('error'); card.classList.add('show');
    card.innerHTML = `<div style="min-width:0;"><div class="t-emp-name">${esc(emp.name)} <span class="emp-id-pill" style="margin-left:4px;">${esc(emp.id)}</span></div><div class="t-emp-sub">${esc(emp.dept)} &bull; ${emp.payType === 'salary' ? 'Salary' : 'Daily Wager'}</div></div>${renderActionCell(day.lastAction)}`;
    return;
  }

  const found = [], missing = [];
  [...new Set(ids.map(normalizeEmpId))].forEach(id => {
    const emp = state.staff.find(e => e.id === id);
    if (emp) found.push(emp); else missing.push(id);
  });
  card.classList.add('show'); card.classList.toggle('error', !found.length);
  card.innerHTML = `<div style="width:100%;min-width:0;"><div class="t-emp-name" style="margin-bottom:3px;">${found.length} employee(s) selected</div><div style="display:flex;flex-wrap:wrap;">${found.map(e => `<span class="emp-id-pill" style="margin:2px 3px 2px 0;">${esc(e.id)} ${esc(e.name.split(' ')[0])}</span>`).join('')}</div>${missing.length ? `<div class="t-emp-sub" style="color:#dc2626;margin-top:3px;">Not found: ${esc(missing.join(', '))}</div>` : ''}</div>`;
}

/* =========================================================================
   8. QR CAMERA SCANNER (Always-Visible Standby Mode + 2s Cooldown)
   ========================================================================= */
function setScannerStandbyUI(isLive, label = '', actionKey = '') {
  const scannerCard = document.getElementById('scannerCard') || document.getElementById('cameraBox');
  const statusText = document.getElementById('statusText') || document.getElementById('camText');
  if (scannerCard) {
    scannerCard.classList.toggle('is-live', isLive);
    scannerCard.classList.toggle('open', isLive);
    if (isLive) {
      const base = getBaseAction(actionKey || label);
      scannerCard.style.setProperty('--active-color', ACTION_COLORS[base] || '#16a34a');
    } else {
      scannerCard.style.setProperty('--active-color', '#16a34a');
    }
  }
  if (statusText) {
    statusText.textContent = isLive ? `Scanning: ${label}` : 'Camera Ready (Standby)';
  }
  if (!isLive) {
    document.querySelectorAll('.act-card').forEach(c => c.classList.remove('active'));
  }
}

async function stopScanner() {
  state.isScanning = false;
  state.lastScan = { id: '', at: 0 }; // Reset cooldown whenever camera closes
  if (state.html5Qr) {
    try { if (state.html5Qr.isScanning) await state.html5Qr.stop(); state.html5Qr.clear(); } catch (_) {}
    state.html5Qr = null;
  }
  setScannerStandbyUI(false);
}

async function startScanner(actionLabel) {
  await stopScanner();
  if (typeof Html5Qrcode === 'undefined') { showScanBanner('Scanner library unavailable offline. Use manual ID.', '', true); return; }
  document.querySelectorAll('.act-card').forEach(c => c.classList.toggle('active', c.dataset.action === state.selectedAction));
  setScannerStandbyUI(true, actionLabel, state.selectedAction);
  
  try {
    state.html5Qr = new Html5Qrcode('qr-reader', { experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
    state.isScanning = true;
    await state.html5Qr.start(
      { facingMode: 'environment' },
      { fps: 15, qrbox: (vw, vh) => ({ width: Math.min(280, Math.floor(vw * 0.85)), height: Math.min(200, Math.floor(vh * 0.8)) }) },
      decodedText => {
        if (!state.isScanning) return;
        const normId = normalizeEmpId(decodedText);
        const now = Date.now();
        if (state.lastScan.id === normId && now - state.lastScan.at < CONFIG.SCAN_COOLDOWN_MS) return;
        state.lastScan = { id: normId, at: now };
        playBeep('scan');
        markPunch(normId, { action: actionLabel, notes: 'QR Scan' });
      },
      () => {}
    );
  } catch (_) {
    await stopScanner();
    showScanBanner('Camera unavailable. Use manual ID entry.', '', true);
  }
}

/* =========================================================================
   9. INTERACTIONS: SWIPE, DOUBLE-TAP, THEME, SCALE & NAVIGATION
   ========================================================================= */
function switchPage(pageId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.page === pageId));
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === pageId));
  if (pageId !== 'pageAttendance') stopScanner();
}

function setEntryMode(mode) {
  const next = mode === 'manual' ? 'manual' : 'scan';
  const track = document.getElementById('modeTrack');
  document.querySelectorAll('.mode-tab[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === next));
  if (track) { track.classList.remove('dragging'); track.style.transform = next === 'manual' ? 'translate3d(-50%, 0, 0)' : 'translate3d(0%, 0, 0)'; }
  document.getElementById('paneScan')?.classList.toggle('active', next === 'scan');
  document.getElementById('paneManual')?.classList.toggle('active', next === 'manual');
  document.getElementById('manualMarkBtn')?.classList.toggle('show', next === 'manual');
  if (next === 'manual') {
    stopScanner();
    const dInp = document.getElementById('manualDate'), tInp = document.getElementById('manualTime');
    if (dInp && !dInp.value) dInp.value = getTodayIso();
    if (tInp && !tInp.value) tInp.value = getNowTime24();
    syncManualDateDisplay();
  }
}

function updateGateOutSubState() {
  const gateSub = document.getElementById('gateOutSub');
  if (!gateSub) return;
  const isGateOut = state.selectedAction === 'Gate Out';
  gateSub.classList.toggle('open', isGateOut);
  gateSub.setAttribute('aria-disabled', isGateOut ? 'false' : 'true');
  gateSub.querySelectorAll('.gate-sub-btn').forEach(btn => {
    btn.disabled = !isGateOut;
    btn.classList.toggle('active', isGateOut && btn.dataset.reason === state.gateOutReason);
  });
}

function syncThemeIcon() {
  const icon = document.getElementById('themeIcon');
  if (!icon) return;
  icon.innerHTML = document.documentElement.classList.contains('dark')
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
  document.querySelectorAll('.split-btn, .break-summary, .break-seg-btn').forEach(el => el.classList.toggle('active', el.dataset.filter === state.filter));
  renderAll(false);
}

async function hardRefreshApp() {
  showToast('Clearing cache & updating...');
  try {
    if ('caches' in window) await Promise.all((await caches.keys()).map(k => caches.delete(k)));
    if ('serviceWorker' in navigator) await Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.unregister()));
  } catch (_) {}
  window.location.replace(`${window.location.href.split('?')[0].split('#')[0]}?v=${Date.now()}`);
}

function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => switchPage(btn.dataset.page)));
  document.querySelectorAll('.mode-tab[data-mode]').forEach(btn => btn.addEventListener('click', () => setEntryMode(btn.dataset.mode)));
  document.querySelectorAll('.kpi-simple').forEach(btn => btn.addEventListener('click', () => setFilter(btn.dataset.kpi)));
  document.querySelectorAll('[data-filter]').forEach(el => el.addEventListener('click', () => setFilter(el.dataset.filter)));

  const bindSearch = (inpId, clrId) => {
    const inp = document.getElementById(inpId), clr = document.getElementById(clrId);
    if (!inp || !clr) return;
    inp.addEventListener('input', () => { clr.classList.toggle('show', inp.value.length > 0); renderAll(false); });
    clr.addEventListener('click', () => { inp.value = ''; clr.classList.remove('show'); renderAll(false); });
  };
  bindSearch('empSearch', 'empSearchClear');
  bindSearch('punchSearch', 'punchSearchClear');

  document.getElementById('manualDate')?.addEventListener('change', syncManualDateDisplay);
  document.getElementById('manualDate')?.addEventListener('input', syncManualDateDisplay);

  document.querySelectorAll('.gate-sub-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (state.selectedAction !== 'Gate Out') return;
      document.querySelectorAll('.gate-sub-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.gateOutReason = btn.dataset.reason;
      const label = `Gate Out (${state.gateOutReason})`;
      const sel = document.getElementById('manualActionSelect');
      if (sel && Array.from(sel.options).some(o => o.value === label)) sel.value = label;
      if (document.getElementById('paneManual')?.classList.contains('active')) return;
      startScanner(label);
    });
  });

  // Action Cards: Single Tap = Scanner Toggle, Double Tap = Manual Entry + Keypad Focus
  document.querySelectorAll('.act-card').forEach(card => {
    let lastTapAt = 0;
    card.addEventListener('click', () => {
      const action = card.dataset.action;
      const now = Date.now();
      const isDoubleTap = (now - lastTapAt) < 350;
      lastTapAt = now;
      playBeep('tap');
      const alreadySame = state.isScanning && state.selectedAction === action;
      state.selectedAction = action;
      if (action === 'Gate Out' && !alreadySame) {
        state.gateOutReason = '';
      }
      document.querySelectorAll('.act-card').forEach(c => c.classList.toggle('active', c === card));
      updateGateOutSubState();
      const label = action === 'Gate Out' ? (state.gateOutReason ? `Gate Out (${state.gateOutReason})` : 'Gate Out') : action;

      if (isDoubleTap) {
        setEntryMode('manual');
        const sel = document.getElementById('manualActionSelect');
        if (sel && Array.from(sel.options).some(o => o.value === label)) sel.value = label;
        const inp = document.getElementById('manualId');
        if (inp) setTimeout(() => { inp.focus({ preventScroll: true }); inp.click(); }, 60);
        return;
      }
      if (document.getElementById('paneManual')?.classList.contains('active')) {
        const sel = document.getElementById('manualActionSelect');
        if (sel && Array.from(sel.options).some(o => o.value === label)) sel.value = label;
        return;
      }
      if (alreadySame) { stopScanner(); showToast('Scanner closed'); }
      else if (action === 'Gate Out' && !state.gateOutReason) {
        stopScanner();
        document.querySelectorAll('.act-card').forEach(c => c.classList.toggle('active', c === card));
        showToast('Select Factory Work or Personal Work');
      }
      else startScanner(label);
    });
  });

  document.getElementById('stopBtn')?.addEventListener('click', stopScanner);
  document.getElementById('closeBtn')?.addEventListener('click', stopScanner);

  // Manual Input & Live Employee Preview
  const manualId = document.getElementById('manualId');
  const manualClear = document.getElementById('manualClearBtn');
  if (manualId && manualClear) {
    manualId.addEventListener('input', () => {
      manualClear.classList.toggle('show', manualId.value.length > 0);
      updateEmpPreview(manualId.value);
    });
    manualClear.addEventListener('click', () => {
      manualId.value = ''; manualClear.classList.remove('show'); updateEmpPreview(''); manualId.focus();
    });
    manualId.addEventListener('keydown', e => { if (e.key === 'Enter') submitManualEntry(); });
  }

  function submitManualEntry() {
    markPunch(manualId?.value, {
      action: document.getElementById('manualActionSelect')?.value || null,
      date: document.getElementById('manualDate')?.value ? formatDateLabel(document.getElementById('manualDate').value) : undefined,
      time: document.getElementById('manualTime')?.value ? formatTime24To12(document.getElementById('manualTime').value) : undefined,
      notes: 'Manual Entry'
    });
  }
  document.getElementById('manualMarkBtn')?.addEventListener('click', submitManualEntry);
  document.getElementById('manualDate')?.addEventListener('change', syncManualDateDisplay);
  document.getElementById('manualDate')?.addEventListener('input', syncManualDateDisplay);
  const pageAtt = document.getElementById('pageAttendance');
  const viewport = document.getElementById('modeViewport');
  const track = document.getElementById('modeTrack');
  if (pageAtt && viewport && track) {
    let sx = 0, sy = 0, cdx = 0, drag = false, horiz = null, basePct = 0;
    pageAtt.addEventListener('touchstart', e => {
      if (e.target.closest('input, select, textarea')) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; cdx = 0; drag = true; horiz = null;
      basePct = document.getElementById('paneManual')?.classList.contains('active') ? -50 : 0;
    }, { passive: true });
    pageAtt.addEventListener('touchmove', e => {
      if (!drag) return;
      const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
      if (horiz === null) { if (Math.abs(dx) > 8 || Math.abs(dy) > 8) horiz = Math.abs(dx) > Math.abs(dy); else return; }
      if (!horiz) return;
      cdx = dx; track.classList.add('dragging');
      track.style.transform = `translate3d(${Math.max(-50, Math.min(0, basePct + (dx / (viewport.offsetWidth || 1)) * 50))}%, 0, 0)`;
    }, { passive: true });
    const endDrag = () => {
      if (!drag) return; drag = false; track.classList.remove('dragging');
      if (horiz) {
        const thr = (viewport.offsetWidth || 1) * 0.18;
        if (basePct === 0 && cdx < -thr) setEntryMode('manual');
        else if (basePct === -50 && cdx > thr) setEntryMode('scan');
        else setEntryMode(basePct === -50 ? 'manual' : 'scan');
      }
      horiz = null;
    };
    pageAtt.addEventListener('touchend', endDrag, { passive: true });
    pageAtt.addEventListener('touchcancel', endDrag, { passive: true });
  }

  // Delete modal
  document.getElementById('feedTableBody')?.addEventListener('click', e => {
    const btn = e.target.closest('.feed-del'); if (btn) openDeleteConfirm(btn.dataset.uid);
  });
  document.getElementById('confirmCancel')?.addEventListener('click', closeDeleteConfirm);
  document.getElementById('confirmBackdrop')?.addEventListener('click', closeDeleteConfirm);
  document.getElementById('confirmDelete')?.addEventListener('click', confirmDeletePunch);

  // Header Controls
  document.getElementById('syncBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('syncBtn'); btn.classList.add('spinning');
    await flushQueues(); await fetchSheetData(); btn.classList.remove('spinning');
    showToast('Synced with Google Sheets');
  });
  document.getElementById('themeBtn')?.addEventListener('click', () => {
    const isDark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem(CONFIG.STORAGE_KEYS.THEME, isDark ? 'dark' : 'light'); } catch (_) {}
    syncThemeIcon();
  });
  const drawer = document.getElementById('drawer');
  document.getElementById('menuBtn')?.addEventListener('click', () => drawer.classList.add('open'));
  document.getElementById('drawerBg')?.addEventListener('click', () => drawer.classList.remove('open'));
  document.getElementById('drawerClose')?.addEventListener('click', () => drawer.classList.remove('open'));
  document.getElementById('sizeMinus')?.addEventListener('click', () => applyScale(state.uiScale - 0.05));
  document.getElementById('sizePlus')?.addEventListener('click', () => applyScale(state.uiScale + 0.05));
  document.getElementById('sizeReset')?.addEventListener('click', () => { applyScale(1.00); showToast('Reset to 100%'); });
  document.getElementById('hardRefreshBtn')?.addEventListener('click', hardRefreshApp);

  window.addEventListener('online', async () => { updateNetworkDot(); await flushQueues(); await fetchSheetData(); });
  window.addEventListener('offline', updateNetworkDot);
}

/* =========================================================================
   10. APPLICATION BOOTSTRAP
   ========================================================================= */
(async function init() {
  try {
    if (localStorage.getItem(CONFIG.STORAGE_KEYS.THEME) === 'dark') document.documentElement.classList.add('dark');
    const s = parseFloat(localStorage.getItem(CONFIG.STORAGE_KEYS.SCALE) || '1');
    state.uiScale = (!Number.isNaN(s) && s >= 0.85 && s <= 1.25) ? s : 1.00;
  } catch (_) {}
  applyScale(state.uiScale);
  syncThemeIcon();
  updateGateOutSubState();
  syncManualDateDisplay();
  setScannerStandbyUI(false);
  loadCache();
  updateNetworkDot();
  bindEvents();
  renderAll(true);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  await flushQueues();
  await fetchSheetData();
  setInterval(enforceOvernightAutoClose, 60 * 1000);
})();