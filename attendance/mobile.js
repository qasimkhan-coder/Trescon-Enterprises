'use strict';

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
  TONE: { working: '#16a34a', break: '#f59e0b', out: '#2563eb', absent: '#dc2626' },
  SCAN_COOLDOWN_MS: 1800
};

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const state = {
  staff: [],
  punches: [],
  queue: [],
  deleteQueue: [],
  filter: 'salary',
  searchQuery: '',
  punchQuery: '',
  selectedAction: 'Clock In',
  html5Qr: null,
  isScanning: false,
  isSyncing: false,
  lastScan: { id: '', at: 0 },
  audioCtx: null
};

/* ---------------- Helpers ---------------- */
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

function getTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function formatDateLabel(isoDate) {
  const src = isoDate || getTodayIso();
  const [y, m, d] = src.split('-');
  const mi = parseInt(m, 10) - 1;
  if (!y || mi < 0 || mi > 11 || !d) return src;
  return `${String(d).padStart(2, '0')}-${MONTHS[mi]}-${y}`;
}

function normalizeDateKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDateLabel(s);
  const m = s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})$/);
  if (m) {
    const day = m[1].padStart(2, '0');
    const mon = m[2][0].toUpperCase() + m[2].slice(1).toLowerCase();
    return `${day}-${mon}-${m[3]}`;
  }
  return s;
}

function formatTimeLabel(hhmm) {
  if (!hhmm) return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mStr || '00'} ${suffix}`;
}

function normalizePayType(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (v.includes('daily') || v.includes('wager') || v === 'dw' || v.includes('dihadi')) return 'daily';
  return 'salary';
}

function hasValidApiUrl() {
  return Boolean(CONFIG.APPS_SCRIPT_URL) && !CONFIG.APPS_SCRIPT_URL.includes('REPLACE_WITH_YOUR_DEPLOYMENT_ID');
}

function playBeep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!state.audioCtx) state.audioCtx = new AC();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();
    const osc = state.audioCtx.createOscillator();
    const gain = state.audioCtx.createGain();
    osc.frequency.setValueAtTime(880, state.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, state.audioCtx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.25, state.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, state.audioCtx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(state.audioCtx.destination);
    osc.start();
    osc.stop(state.audioCtx.currentTime + 0.24);
  } catch (_) {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

let bannerTimer = null;
function showScanBanner(text, time = '', isError = false) {
  const el = document.getElementById('scanBanner');
  document.getElementById('bannerText').textContent = text;
  document.getElementById('bannerTime').textContent = time || '';
  el.classList.toggle('error', Boolean(isError));
  el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

/* ---------------- Persistence ---------------- */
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

/* ---------------- Attendance Rules Engine ---------------- */
function getTodayPunchesFor(empId, todayLabel) {
  return state.punches
    .filter(p => p.id === empId && normalizeDateKey(p.date) === todayLabel)
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));
}

function computeEmpDayState(emp, todayLabel) {
  const empPunches = getTodayPunchesFor(emp.id, todayLabel);
  let hasClockIn = false;
  let hasClockOut = false;
  let breakOpen = false;
  let gateOpen = false;
  let hasBreakToday = false;
  let lastAction = 'Not Arrived';
  let lastTime = '--';
  let status = 'absent';

  for (const p of empPunches) {
    lastAction = p.action;
    lastTime = p.time || '--';
    if (p.action === 'Clock In') {
      hasClockIn = true;
      status = 'working';
    } else if (p.action === 'Clock Out') {
      hasClockOut = true;
      breakOpen = false;
      gateOpen = false;
      status = 'out';
    } else if (p.action === 'Break') {
      breakOpen = true;
      hasBreakToday = true;
      status = 'break';
    } else if (p.action === 'Break Out') {
      breakOpen = false;
      status = gateOpen ? 'break' : 'working';
    } else if (p.action === 'Gate Out') {
      gateOpen = true;
      status = 'break';
    } else if (p.action === 'Gate In') {
      gateOpen = false;
      status = breakOpen ? 'break' : 'working';
    }
  }

  return {
    empPunches, hasClockIn, hasClockOut, breakOpen, gateOpen,
    hasBreakToday, lastAction, lastTime, status
  };
}

function validatePunch(emp, action, dateLabel) {
  if (!emp) return { ok: false, reason: 'Employee not found in Google Sheet.' };
  if (String(emp.status || 'Active').toLowerCase() === 'inactive') {
    return { ok: false, reason: `${emp.id} is Inactive.` };
  }
  if (normalizePayType(emp.payType) === 'daily' && !CONFIG.DAILY_WAGER_ACTIONS.has(action)) {
    return { ok: false, reason: 'Daily Wager: sirf Clock In aur Clock Out allowed hain.' };
  }

  const day = computeEmpDayState(emp, normalizeDateKey(dateLabel));
  switch (action) {
    case 'Clock In':
      return day.hasClockIn ? { ok: false, reason: 'Clock In din mein sirf 1 baar ho sakta hai.' } : { ok: true };
    case 'Clock Out':
      if (!day.hasClockIn) return { ok: false, reason: 'Pehle Clock In zaroori hai.' };
      if (day.hasClockOut) return { ok: false, reason: 'Clock Out din mein sirf 1 baar ho sakta hai.' };
      if (day.breakOpen) return { ok: false, reason: 'Pehle Break Out complete karein.' };
      if (day.gateOpen) return { ok: false, reason: 'Pehle Gate In complete karein.' };
      return { ok: true };
    case 'Break':
      if (!day.hasClockIn) return { ok: false, reason: 'Pehle Clock In zaroori hai.' };
      if (day.hasClockOut) return { ok: false, reason: 'Clock Out ke baad Break nahi ho sakti.' };
      if (day.gateOpen) return { ok: false, reason: 'Gate Out ke dauran Break nahi ho sakti.' };
      if (day.breakOpen) return { ok: false, reason: 'Break pehle se open hai; pehle Break Out karein.' };
      return { ok: true };
    case 'Break Out':
      if (!day.hasClockIn) return { ok: false, reason: 'Pehle Clock In zaroori hai.' };
      if (!day.breakOpen) return { ok: false, reason: 'Break Out sirf tab jab Break open ho.' };
      return { ok: true };
    case 'Gate Out':
      if (!day.hasClockIn) return { ok: false, reason: 'Pehle Clock In zaroori hai.' };
      if (day.hasClockOut) return { ok: false, reason: 'Clock Out ke baad Gate Out nahi ho sakta.' };
      if (day.gateOpen) return { ok: false, reason: 'Gate Out pehle se open hai; pehle Gate In karein.' };
      return { ok: true };
    case 'Gate In':
      if (!day.hasClockIn) return { ok: false, reason: 'Pehle Clock In zaroori hai.' };
      if (!day.gateOpen) return { ok: false, reason: 'Gate In sirf tab jab Gate Out open ho.' };
      return { ok: true };
    default:
      return { ok: false, reason: 'Invalid attendance action.' };
  }
}

/* ---------------- Google Sheets API ---------------- */
function updateNetChip() {
  const chip = document.getElementById('netChip');
  const label = document.getElementById('netLabel');
  const syncTag = document.getElementById('syncTag');
  const pendingTotal = state.queue.length + state.deleteQueue.length;
  const online = navigator.onLine;

  chip.classList.remove('offline', 'syncing');
  if (state.isSyncing) {
    chip.classList.add('syncing');
    label.textContent = 'Syncing';
  } else if (!online) {
    chip.classList.add('offline');
    label.textContent = 'Offline';
  } else {
    label.textContent = pendingTotal ? `Queue (${pendingTotal})` : 'Online';
  }
  syncTag.textContent = pendingTotal ? `Sync (${pendingTotal})` : 'Sync';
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
  const status =
    action === 'Clock Out' ? 'out' :
    (action === 'Break' || action === 'Gate Out') ? 'break' : 'working';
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
    updateNetChip();
    return;
  }

  state.isSyncing = true;
  updateNetChip();
  try {
    const todayLabel = formatDateLabel(getTodayIso());
    const url = `${CONFIG.APPS_SCRIPT_URL}?action=bootstrap&date=${encodeURIComponent(todayLabel)}&_=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (Array.isArray(data.employees)) {
      state.staff = data.employees.map(normalizeStaffRow).filter(e => e.id);
    }
    if (Array.isArray(data.attendance)) {
      const serverPunches = data.attendance
        .map((r, i) => normalizePunchRow(r, i))
        .filter(p => p.date === todayLabel)
        .filter(p => !state.deleteQueue.some(d => isSamePunchRecord(d, p)));

      const pendingPunches = state.queue
        .filter(q => normalizeDateKey(q.date) === todayLabel)
        .map((q, i) => normalizePunchRow({ ...q, pending: true }, 100000 + i));

      state.punches = [...pendingPunches, ...serverPunches];
    }
    saveCache();
    renderAll();
  } catch (err) {
    console.error('Sheet fetch error:', err);
    showToast(hasValidApiUrl() ? 'Sheet fetch failed — check URL/access' : 'Set APPS_SCRIPT_URL first');
  } finally {
    state.isSyncing = false;
    updateNetChip();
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
  updateNetChip();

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
  updateNetChip();
  renderAll();
}

/* ---------------- Punching & Delete ---------------- */
async function markPunch(rawId, opts = {}) {
  const id = normalizeEmpId(rawId);
  if (!id) return;

  const emp = state.staff.find(e => e.id === id);
  const action = opts.action || state.selectedAction;
  const todayIso = getTodayIso();
  const todayLabel = formatDateLabel(todayIso);
  const date = normalizeDateKey(opts.date || todayLabel);
  if (date !== todayLabel) {
    showScanBanner('Sirf aaj ki date allow hai', todayLabel, true);
    return;
  }

  const time = opts.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const check = validatePunch(emp, action, date);
  if (!check.ok) {
    showScanBanner(check.reason, id, true);
    showToast(check.reason);
    return;
  }

  const status =
    action === 'Clock Out' ? 'out' :
    (action === 'Break' || action === 'Gate Out') ? 'break' : 'working';

  const punch = {
    uid: `${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    seq: Date.now(),
    id,
    name: emp.name,
    dept: emp.dept,
    action,
    status,
    date,
    time,
    mode: navigator.onLine ? 'Online' : 'Offline',
    notes: opts.notes || '',
    pending: !navigator.onLine
  };

  state.punches.unshift(punch);
  if (!navigator.onLine) state.queue.push(punch);
  saveCache();
  renderAll();
  playBeep();
  showScanBanner(`${emp.name} — ${action}`, time, false);

  if (navigator.onLine) {
    try {
      await postToSheet({ action: 'punch', payload: punch });
    } catch (_) {
      punch.pending = true;
      state.queue.push(punch);
      saveCache();
      updateNetChip();
      showToast('Queued offline for sync');
    }
  } else {
    updateNetChip();
    showToast('Saved offline — will sync when online');
  }
}

async function deletePunch(uid) {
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
  renderAll();
  updateNetChip();
  showToast(`Removed ${removed.id} (${removed.action})`);

  if (!wasQueued && navigator.onLine && hasValidApiUrl()) {
    try {
      const ok = await postToSheet({ action: 'deletePunch', payload: removed });
      if (ok) {
        state.deleteQueue = state.deleteQueue.filter(d => !isSamePunchRecord(d, removed));
        saveCache();
        updateNetChip();
      }
    } catch (_) {
      showToast('Delete queued for sheet sync');
    }
  }
}

/* ---------------- Rendering ---------------- */
function renderEmpTiles(rows) {
  const listEl = document.getElementById('empTilesList');
  if (!rows.length) {
    listEl.innerHTML = '<div class="emp-sub" style="text-align:center;padding:18px;">No matching employees</div>';
    return;
  }
  listEl.innerHTML = rows.map(({ emp, day }) => {
    const initials = emp.name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('');
    return `
      <div class="emp-tile" style="--tone:${CONFIG.TONE[day.status] || '#64748b'}">
        <div class="emp-left">
          <div class="emp-avatar">${esc(initials || 'EM')}</div>
          <div class="emp-body">
            <div class="emp-name">${esc(emp.name)}</div>
            <div class="emp-meta-row">
              <span class="emp-id-pill">${esc(emp.id)}</span>
              <span class="emp-sub">${esc(emp.dept)}</span>
              <span class="emp-id-pill">${emp.payType === 'daily' ? 'Daily' : 'Salary'}</span>
            </div>
          </div>
        </div>
        <div class="emp-right">
          <span class="badge ${esc(day.status)}"><span class="badge-dot"></span>${esc(day.lastAction)}</span>
          <span class="emp-time">${esc(day.lastTime)}</span>
        </div>
      </div>
    `;
  }).join('');
}

function renderAll() {
  const todayLabel = formatDateLabel(getTodayIso());
  document.getElementById('todayDatePill').textContent = todayLabel;

  const enriched = state.staff.map(emp => ({
    emp,
    day: computeEmpDayState(emp, todayLabel)
  }));

  document.getElementById('cSalary').textContent = enriched.filter(x => x.emp.payType === 'salary').length;
  document.getElementById('cDaily').textContent = enriched.filter(x => x.emp.payType === 'daily').length;
  document.getElementById('cWorking').textContent = enriched.filter(x => x.day.hasClockIn).length;
  document.getElementById('cBreak').textContent = enriched.filter(x => x.day.hasBreakToday).length;
  document.getElementById('cAbsent').textContent = enriched.filter(x => !x.day.hasClockIn).length;
  document.getElementById('cOut').textContent = enriched.filter(x => x.day.hasClockOut).length;

  const todayPunches = state.punches.filter(p => normalizeDateKey(p.date) === todayLabel);
  const actionCounts = Object.fromEntries(CONFIG.ALL_ACTIONS.map(a => [a, 0]));
  for (const p of todayPunches) {
    if (actionCounts[p.action] !== undefined) actionCounts[p.action] += 1;
  }
  document.getElementById('qClockIn').textContent = actionCounts['Clock In'];
  document.getElementById('qClockOut').textContent = actionCounts['Clock Out'];
  document.getElementById('qBreak').textContent = actionCounts['Break'];
  document.getElementById('qBreakOut').textContent = actionCounts['Break Out'];
  document.getElementById('qGateOut').textContent = actionCounts['Gate Out'];
  document.getElementById('qGateIn').textContent = actionCounts['Gate In'];

  const q = state.searchQuery.trim().toLowerCase();
  document.getElementById('empSearchClear').classList.toggle('show', state.searchQuery.length > 0);

  const filteredStaff = enriched.filter(({ emp, day }) => {
    let matchFilter = true;
    if (state.filter === 'salary') matchFilter = emp.payType === 'salary';
    else if (state.filter === 'daily') matchFilter = emp.payType === 'daily';
    else if (state.filter === 'working') matchFilter = day.hasClockIn;
    else if (state.filter === 'break') matchFilter = day.hasBreakToday;
    else if (state.filter === 'absent') matchFilter = !day.hasClockIn;
    else if (state.filter === 'out') matchFilter = day.hasClockOut;

    if (!matchFilter) return false;
    if (!q) return true;
    return (
      emp.id.toLowerCase().includes(q) ||
      emp.name.toLowerCase().includes(q) ||
      emp.dept.toLowerCase().includes(q)
    );
  });

  document.getElementById('listCount').textContent = filteredStaff.length;
  renderEmpTiles(filteredStaff);

  const pq = state.punchQuery.trim().toLowerCase();
  document.getElementById('punchSearchClear').classList.toggle('show', state.punchQuery.length > 0);
  const filteredPunches = pq
    ? todayPunches.filter(p =>
        (p.id || '').toLowerCase().includes(pq) ||
        (p.name || '').toLowerCase().includes(pq) ||
        (p.dept || '').toLowerCase().includes(pq) ||
        (p.action || '').toLowerCase().includes(pq)
      )
    : todayPunches;

  document.getElementById('punchCount').textContent = filteredPunches.length;
  document.getElementById('feedList').innerHTML = filteredPunches.length
    ? filteredPunches.map(p => `
      <div class="feed-item" style="--tone:${CONFIG.TONE[p.status] || '#64748b'}">
        <div class="feed-left">
          <div class="feed-name">${esc(p.name || p.id)}${p.pending ? ' • Queued' : ''}</div>
          <div class="feed-meta">
            <span class="emp-id-pill">${esc(p.id)}</span>
            <span class="feed-dept">${esc(p.dept || 'General')}</span>
          </div>
        </div>
        <div class="feed-right">
          <span class="badge ${esc(p.status || 'working')}"><span class="badge-dot"></span>${esc(p.action)}</span>
          <div class="feed-time-col">
            <span class="feed-time">${esc(p.time)}</span>
            ${p.date ? `<span class="feed-date">${esc(p.date)}</span>` : ''}
          </div>
          <button type="button" class="feed-del" data-uid="${esc(p.uid)}" aria-label="Delete punch" title="Delete entry">&times;</button>
        </div>
      </div>
    `).join('')
    : '<div class="emp-sub" style="text-align:center;padding:12px;">No punches today</div>';
}

/* ---------------- QR Scanner ---------------- */
async function stopScanner() {
  state.isScanning = false;
  if (state.html5Qr) {
    try {
      if (state.html5Qr.isScanning) await state.html5Qr.stop();
      state.html5Qr.clear();
    } catch (_) {}
    state.html5Qr = null;
  }
  document.getElementById('cameraBox').classList.remove('open');
}

async function toggleScanner(action) {
  if (state.isScanning && state.selectedAction === action) {
    await stopScanner();
    showScanBanner('Scanner OFF', '');
    return;
  }
  state.selectedAction = action;
  document.getElementById('manualAction').value = action;
  document.querySelectorAll('#actions .act-card').forEach(b => b.classList.toggle('active', b.dataset.action === action));
  await stopScanner();

  if (typeof Html5Qrcode === 'undefined') {
    showScanBanner('Scanner library offline — reload online once', action, true);
    return;
  }
  document.getElementById('cameraBox').classList.add('open');
  document.getElementById('camText').textContent = `Scanning: ${action}`;
  try {
    state.html5Qr = new Html5Qrcode('qr-reader', {
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    });
    state.isScanning = true;
    await state.html5Qr.start(
      { facingMode: 'environment' },
      {
        fps: 15,
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          const width = Math.max(180, Math.min(180, Math.floor(minEdge * 0.72)));
          const height = Math.max(180, Math.min(180, Math.floor(width * 0.7)));
          return { width, height };
        },
        videoConstraints: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      },
      async (txt) => {
        if (!state.isScanning) return;
        const normId = normalizeEmpId(txt);
        const now = Date.now();
        if (state.lastScan.id === normId && now - state.lastScan.at < CONFIG.SCAN_COOLDOWN_MS) return;
        state.lastScan = { id: normId, at: now };
        state.isScanning = false;
        markPunch(normId, { action: state.selectedAction, notes: 'QR Scan' });
        stopScanner();
      },
      () => {}
    );
  } catch (_) {
    await stopScanner();
    showScanBanner('Camera error — use manual ID', action, true);
  }
}



/* ---------------- UI & Events ---------------- */
let appScale = 100;
try {
  const saved = parseInt(localStorage.getItem(CONFIG.STORAGE_KEYS.SCALE) || '100', 10);
  if (!Number.isNaN(saved)) appScale = saved;
} catch (_) {}

function applyScale(val) {
  appScale = Math.min(120, Math.max(85, val));
  document.documentElement.style.setProperty('--ui-scale', (appScale / 100).toFixed(2));
  document.getElementById('sizePercent').textContent = `${appScale}%`;
  try { localStorage.setItem(CONFIG.STORAGE_KEYS.SCALE, String(appScale)); } catch (_) {}
}

function syncThemeTag() {
  document.getElementById('themeTag').textContent = document.documentElement.classList.contains('dark') ? 'Light' : 'Dark';
}

function bindEvents() {
  document.getElementById('sizeMinus').addEventListener('click', () => applyScale(appScale - 5));
  document.getElementById('sizePlus').addEventListener('click', () => applyScale(appScale + 5));
  document.getElementById('sizeReset').addEventListener('click', () => { applyScale(100); showToast('Reset to 100%'); });

  const manualIdEl = document.getElementById('manualId');
  const manualExtraEl = document.getElementById('manualExtra');
  const manualDateEl = document.getElementById('manualDate');
  const manualTimeEl = document.getElementById('manualTime');
  const manualActionEl = document.getElementById('manualAction');

  function syncManualDefaults() {
    const now = new Date();
    manualDateEl.value = getTodayIso();
    manualTimeEl.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    manualActionEl.value = state.selectedAction;
  }
  syncManualDefaults();

  manualIdEl.addEventListener('input', () => {
    const hasVal = manualIdEl.value.trim().length > 0;
    manualExtraEl.classList.toggle('open', hasVal);
    if (hasVal && !manualDateEl.value) syncManualDefaults();
  });

  document.getElementById('manualMarkBtn').addEventListener('click', () => {
    const val = manualIdEl.value.trim();
    if (!val) return;
    markPunch(val, {
      action: manualActionEl.value || state.selectedAction,
      date: formatDateLabel(getTodayIso()),
      time: formatTimeLabel(manualTimeEl.value),
      notes: 'No QR'
    });
    manualIdEl.value = '';
    manualExtraEl.classList.remove('open');
    syncManualDefaults();
  });

  document.getElementById('feedList').addEventListener('click', (e) => {
    const btn = e.target.closest('.feed-del');
    if (!btn) return;
    deletePunch(btn.dataset.uid);
  });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.page;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === target));
      if (target !== 'pageAttendance') stopScanner();
    });
  });

  document.querySelectorAll('#kpiGrid .kpi-tile').forEach(btn => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.kpi;
      document.querySelectorAll('#kpiGrid .kpi-tile').forEach(b => b.classList.toggle('active', b === btn));
      document.getElementById('listTitle').textContent = btn.querySelector('.k-title').textContent;
      renderAll();
    });
  });

  const empSearchEl = document.getElementById('empSearch');
  empSearchEl.addEventListener('input', e => { state.searchQuery = e.target.value || ''; renderAll(); });
  document.getElementById('empSearchClear').addEventListener('click', () => {
    state.searchQuery = ''; empSearchEl.value = ''; empSearchEl.focus(); renderAll();
  });

  const punchSearchEl = document.getElementById('punchSearch');
  punchSearchEl.addEventListener('input', e => { state.punchQuery = e.target.value || ''; renderAll(); });
  document.getElementById('punchSearchClear').addEventListener('click', () => {
    state.punchQuery = ''; punchSearchEl.value = ''; punchSearchEl.focus(); renderAll();
  });

  document.querySelectorAll('#actions .act-card').forEach(btn =>
    btn.addEventListener('click', () => toggleScanner(btn.dataset.action))
  );
  document.getElementById('stopBtn').addEventListener('click', stopScanner);

  const drawer = document.getElementById('drawer');
  document.getElementById('menuBtn').onclick = () => { syncThemeTag(); drawer.classList.add('open'); };
  document.getElementById('drawerBg').onclick = () => drawer.classList.remove('open');
  document.getElementById('drawerClose').onclick = () => drawer.classList.remove('open');

  document.getElementById('demoTheme').onclick = () => {
    const isDark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem(CONFIG.STORAGE_KEYS.THEME, isDark ? 'dark' : 'light'); } catch (_) {}
    syncThemeTag();
  };

  document.getElementById('demoSync').onclick = async () => {
    drawer.classList.remove('open');
    await flushQueues();
    await fetchSheetData();
    showToast('Synced with Google Sheet');
  };

  document.getElementById('demoStaff').onclick = () => {
    drawer.classList.remove('open');
    state.filter = 'total';
    state.searchQuery = '';
    empSearchEl.value = '';
    document.querySelectorAll('#kpiGrid .kpi-tile').forEach(b => b.classList.remove('active'));
    document.getElementById('listTitle').textContent = 'All Staff';
    renderAll();
  };

  window.addEventListener('online', async () => {
    updateNetChip();
    await flushQueues();
    await fetchSheetData();
  });
  window.addEventListener('offline', updateNetChip);
}

/* ---------------- Boot ---------------- */
(async function init() {
  try {
    if (localStorage.getItem(CONFIG.STORAGE_KEYS.THEME) === 'dark') {
      document.documentElement.classList.add('dark');
    }
  } catch (_) {}
  applyScale(appScale);
  syncThemeTag();
  loadCache();
  updateNetChip();
  bindEvents();
  renderAll();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  await flushQueues();
  await fetchSheetData();
})();
