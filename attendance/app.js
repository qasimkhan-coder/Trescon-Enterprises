(() => {
  'use strict';

  const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwELLG1gopu3ZXIYP8itYye93ABj-kYTmqimbug9q9Ij3Q_REGaYHpegTvXLay6oZEKdg/exec';
  const ACTIONS_META = [
    ['Clock In', 'in', '#16a34a'],
    ['Clock Out', 'out', '#2563eb'],
    ['Break', 'brk', '#f59e0b'],
    ['Break Out', 'brko', '#7c3aed'],
    ['Gate Out', 'gout', '#e11d48'],
    ['Gate In', 'gin', '#0d9488']
  ];

  const KEYS = {
    EMPLOYEES: 'trescon_qr_employees_v1',
    DEPARTMENTS: 'trescon_qr_departments_v1',
    LOGS: 'trescon_qr_logs_v1',
    QUEUE: 'trescon_qr_offline_queue_v1',
    URL: 'trescon_qr_script_url_v1',
    DARK: 'trescon_qr_dark_v1',
    SHIFT: 'trescon_qr_shift_v1',
    ZOOM: 'trescon_qr_zoom_v1'
  };

  const $ = (id) => document.getElementById(id);
  const makeEl = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const isMobileUI = Boolean($('actions') && $('codeInput') && $('banner'));

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function parseDateToISO(val) {
    if (!val) return todayISO();
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const months = { jan:'01', feb:'02', mar:'03', apr:'04', may:'05', jun:'06', jul:'07', aug:'08', sep:'09', oct:'10', nov:'11', dec:'12' };
    const m = s.match(/^(\d{1,2})[-/\s]([A-Za-z]{3})[-/\s](\d{4})$/);
    if (m) return `${m[3]}-${months[m[2].toLowerCase()] || '01'}-${m[1].padStart(2, '0')}`;
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return todayISO();
  }
  function formatDisplayDate(iso) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const parts = (iso || todayISO()).split('-');
    return parts.length === 3 ? `${parts[2]}-${months[parseInt(parts[1], 10) - 1]}-${parts[0]}` : iso;
  }
  function formatLiveDateTime() {
    const now = new Date();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const day = String(now.getDate()).padStart(2, '0');
    const mon = months[now.getMonth()];
    const yr = now.getFullYear();
    let h = now.getHours();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    const min = String(now.getMinutes()).padStart(2, '0');
    const sec = String(now.getSeconds()).padStart(2, '0');
    return `${day}-${mon}-${yr} ${h}:${min}:${sec} ${ap}`;
  }
  function updateLiveClock() {
    const el = $('desktopDatePill');
    if (el) el.textContent = formatLiveDateTime();
  }
  function formatTime12(dateObj) {
    let h = dateObj.getHours();
    const m = String(dateObj.getMinutes()).padStart(2, '0');
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${ap}`;
  }
  function dateToHHMM(dateObj) {
    return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
  }
  function hhmmTo12(hhmm) {
    const [h, m] = (hhmm || '09:00').split(':').map(Number);
    const d = new Date();
    d.setHours(h || 0, m || 0, 0, 0);
    return formatTime12(d);
  }
  function hhmmToMins(hhmm, fallback) {
    const parts = (hhmm || '').split(':').map(Number);
    return (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) ? parts[0] * 60 + parts[1] : fallback;
  }
  function normalizeId(raw) {
    const id = String(raw || '').trim().toUpperCase();
    return /^\d+$/.test(id) ? 'EMP-' + id.padStart(3, '0') : id;
  }
  function isEmployeeActive(emp) {
    return String((emp && emp.status) || '').trim().toLowerCase() === 'active';
  }

  let employees = JSON.parse(localStorage.getItem(KEYS.EMPLOYEES) || '[]').filter(isEmployeeActive);
  let departments = JSON.parse(localStorage.getItem(KEYS.DEPARTMENTS) || '[]');
  let logs = JSON.parse(localStorage.getItem(KEYS.LOGS) || '[]');
  let offlineQueue = JSON.parse(localStorage.getItem(KEYS.QUEUE) || '[]');
  let scriptUrl = localStorage.getItem(KEYS.URL) || DEFAULT_SCRIPT_URL;
  let shiftTiming = JSON.parse(localStorage.getItem(KEYS.SHIFT) || 'null') || { start: '09:00', end: '18:00' };
  let uiZoom = parseFloat(localStorage.getItem(KEYS.ZOOM) || '1') || 1;

  let selectedAction = isMobileUI ? 'Clock In' : null;
  let selectedExitReason = 'Personal';
  let activeFilter = 'all';
  let totalStaffSelected = false;
  let lastRecordedUid = null;
  let html5QrScanner = null;
  let isScanning = false;
  let isSyncing = false;
  let isPulling = false;
  let lastScanLock = 0;
  let lastScannedKey = '';
  let lastRenderSig = '';

  function saveState() {
    localStorage.setItem(KEYS.EMPLOYEES, JSON.stringify(employees));
    localStorage.setItem(KEYS.DEPARTMENTS, JSON.stringify(departments));
    localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
    localStorage.setItem(KEYS.QUEUE, JSON.stringify(offlineQueue));
    localStorage.setItem(KEYS.URL, scriptUrl);
    localStorage.setItem(KEYS.SHIFT, JSON.stringify(shiftTiming));
    localStorage.setItem(KEYS.ZOOM, String(uiZoom));
  }

  function showToast(msg) {
    const t = $('toastMsg') || $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  let audioCtx;
  document.addEventListener('pointerdown', () => {
    const C = window.AudioContext || window.webkitAudioContext;
    if (C) { audioCtx = audioCtx || new C(); audioCtx.resume(); }
  }, true);
  function beep(ok) {
    if (!audioCtx || !isMobileUI) return;
    (ok ? [[880, 0], [1320, 0.12]] : [[220, 0], [180, 0.2]]).forEach(([f, d]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + d;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.18);
    });
  }

  function setBanner(text, ok, time = '') {
    const banner = $('lastScanBanner') || $('banner');
    const bText = $('lastScanText') || $('bannerText');
    const bTime = $('lastScanTime') || $('bannerTime');
    if (banner) banner.classList.toggle('error', !ok);
    if (bText) bText.textContent = text;
    if (bTime) bTime.textContent = time;
    beep(ok);
  }

  function checkSequence(list) {
    const byTime = (a, b) => (a.time24 || '').localeCompare(b.time24 || '') || (a.stamp || 0) - (b.stamp || 0);
    let inn = false, out = false, brk = false, gate = false;
    for (const p of [...list].sort(byTime)) {
      const a = p.action;
      if (a === 'Clock In') { if (inn) return 'Aaj ka Clock In ho chuka hai'; inn = true; continue; }
      if (!inn) return 'Pehle Clock In karein';
      if (out) return a === 'Clock Out' ? 'Clock Out ho chuka hai' : 'Clock Out ke baad entry nahi ho sakti';
      if (a === 'Clock Out') { if (brk) return 'Pehle Break Out karein'; if (gate) return 'Pehle Gate In karein'; out = true; }
      if (a === 'Break') { if (brk) return 'Break pehle se chal raha hai'; if (gate) return 'Pehle Gate In karein'; brk = true; }
      if (a === 'Break Out') { if (!brk) return 'Pehle Break karein'; brk = false; }
      if (a === 'Gate Out') { if (gate) return 'Gate Out pehle se hai'; if (brk) return 'Pehle Break Out karein'; gate = true; }
      if (a === 'Gate In') { if (!gate) return 'Pehle Gate Out karein'; gate = false; }
    }
    return '';
  }

  function applyZoom() {
    uiZoom = Math.min(1.25, Math.max(0.85, Number(uiZoom.toFixed(2))));
    document.documentElement.style.setProperty('--ui-scale', String(uiZoom));
    if ($('zoomValBtn')) $('zoomValBtn').textContent = `${Math.round(uiZoom * 100)}%`;
    saveState();
  }
  if ($('zoomInBtn')) $('zoomInBtn').addEventListener('click', () => { uiZoom += 0.05; applyZoom(); });
  if ($('zoomOutBtn')) $('zoomOutBtn').addEventListener('click', () => { uiZoom -= 0.05; applyZoom(); });
  if ($('zoomValBtn')) $('zoomValBtn').addEventListener('click', () => { uiZoom = 1; applyZoom(); });
  applyZoom();

  function applyTheme(dark) {
    document.documentElement.classList.toggle('dark', dark);
  }
  applyTheme(localStorage.getItem(KEYS.DARK) === '1');
  const themeToggleBtn = $('darkModeBtn') || $('themeBtn');
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const dark = !document.documentElement.classList.contains('dark');
      localStorage.setItem(KEYS.DARK, dark ? '1' : '0');
      applyTheme(dark);
    });
  }

  function updateTimingUI() {
    const start12 = hhmmTo12(shiftTiming.start);
    const end12 = hhmmTo12(shiftTiming.end);
    if ($('desktopTimingText')) $('desktopTimingText').textContent = `${start12} to ${end12}`;
    if ($('shiftStartInput')) $('shiftStartInput').value = shiftTiming.start;
    if ($('shiftEndInput')) $('shiftEndInput').value = shiftTiming.end;
  }
  updateTimingUI();

  function updateNetUI() {
    const online = navigator.onLine;
    if ($('netDot')) $('netDot').classList.toggle('offline', !online);
    if ($('netText')) $('netText').textContent = online ? 'Online' : 'Offline';
    const pending = offlineQueue.length;
    if ($('syncCount')) $('syncCount').textContent = pending > 0 ? pending : '';
    if ($('syncPill')) $('syncPill').classList.toggle('pending', pending > 0);
  }
  window.addEventListener('online', () => { updateNetUI(); syncOfflineQueue(false); });
  window.addEventListener('offline', updateNetUI);
  updateNetUI();

  function getDepartmentList() {
    const set = new Set();
    departments.forEach(d => { const s = String(d || '').trim(); if (s) set.add(s); });
    employees.forEach(e => { const s = String(e.dept || '').trim(); if (s) set.add(s); });
    return Array.from(set);
  }

  function populateDeptDropdown() {
    const sel = $('newEmpDept');
    if (!sel) return;
    const list = getDepartmentList();
    const prev = sel.value;
    sel.innerHTML = '';
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = 'Select Department';
    sel.appendChild(ph);
    list.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      sel.appendChild(opt);
    });
    if (prev && list.includes(prev)) sel.value = prev;
  }

  function getNextEmpId() {
    let maxNum = 0;
    employees.forEach(e => {
      const m = String(e.id || '').match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
    return 'EMP-' + String(maxNum + 1).padStart(3, '0');
  }

  function getStatusMap(dateIso) {
    const map = {};
    employees.filter(isEmployeeActive).forEach(emp => {
      map[emp.id] = { emp, status: 'absent', lastAction: 'Not Arrived', lastTime: '--', isLate: false };
    });
    logs.filter(log => log.date === dateIso).slice().reverse().forEach(log => {
      if (!map[log.empId]) return;
      const entry = map[log.empId];
      entry.lastAction = log.action;
      entry.lastTime = log.timestamp;
      if (['Clock In', 'Break Out', 'Gate In'].includes(log.action)) entry.status = 'working';
      else if (['Break', 'Gate Out'].includes(log.action)) entry.status = 'break';
      else if (log.action === 'Clock Out') entry.status = 'out';
      if (log.action === 'Clock In' && log.lateIn === 'LATE') entry.isLate = true;
    });
    return map;
  }

  function badgeClass(action, reason) {
    if (['Clock In', 'Gate In', 'Break Out'].includes(action)) return 'working';
    if (action === 'Break') return 'break';
    if (action === 'Clock Out') return 'out';
    if (action === 'Gate Out') return reason === 'Factory Work' ? 'gate-f' : 'gate-p';
    return 'absent';
  }

  const dateFilterEl = $('dateFilter');
  if (dateFilterEl) dateFilterEl.value = todayISO();

  function syncFilterUI() {
    document.querySelectorAll('.filter-pill').forEach(pill => {
      pill.classList.toggle('active', pill.dataset.filter === activeFilter);
    });
    document.querySelectorAll('.kpi-card[data-kpi]').forEach(card => {
      const kpi = card.dataset.kpi;
      const isMatch = kpi === 'total' ? totalStaffSelected : (kpi === activeFilter);
      card.classList.toggle('active-kpi', isMatch);
    });
  }

  function setActiveFilter(filterKey) {
    activeFilter = filterKey || 'all';
    lastRenderSig = '';
    syncFilterUI();
    renderAll(true);
  }

  function renderAll(force = false) {
    const d = dateFilterEl ? (dateFilterEl.value || todayISO()) : todayISO();
    const q = $('searchInput') ? $('searchInput').value.trim().toLowerCase() : '';
    const activeEmployees = employees.filter(isEmployeeActive);
    const sig = `${d}|${activeFilter}|${q}|${activeEmployees.length}|${logs.length}|${offlineQueue.length}|${totalStaffSelected}`;
    if (!force && sig === lastRenderSig) return;
    lastRenderSig = sig;

    const label = formatDisplayDate(d);
    if ($('mobileDatePill')) $('mobileDatePill').textContent = label;
    if ($('datePill')) $('datePill').textContent = label;
    updateLiveClock();

    const activeIdSet = new Set(activeEmployees.map(e => e.id));
    const list = Object.values(getStatusMap(d));
    const total = activeEmployees.length;
    const working = list.filter(x => x.status === 'working').length;
    const brk = list.filter(x => x.status === 'break').length;
    const out = list.filter(x => x.status === 'out').length;
    const absent = list.filter(x => x.status === 'absent').length;
    const late = list.filter(x => x.isLate).length;

    if ($('mTotal')) $('mTotal').textContent = total;
    if ($('mPresent')) $('mPresent').textContent = working + brk + out;
    if ($('mAbsent')) $('mAbsent').textContent = absent;

    if ($('dTotal')) $('dTotal').textContent = total;
    if ($('dSections')) $('dSections').textContent = `${new Set(activeEmployees.map(e => e.dept)).size} Departments`;
    if ($('dWorking')) $('dWorking').textContent = working;
    if ($('dBreak')) $('dBreak').textContent = brk;
    if ($('dOut')) $('dOut').textContent = out;
    if ($('dAbsent')) $('dAbsent').textContent = absent;
    if ($('dLate')) $('dLate').textContent = late;

    const dayLogs = logs.filter(l => l.date === d && activeIdSet.has(l.empId));
    const countLabel = d === todayISO() ? 'Today' : label;
    if ($('punchCountPill')) $('punchCountPill').textContent = `${dayLogs.length} ${countLabel}`;
    if ($('countPill')) $('countPill').textContent = `${countLabel}: ${dayLogs.length}`;

    if ($('feedList')) {
      const feedEl = $('feedList');
      if (isMobileUI) {
        if (dayLogs.length === 0) {
          feedEl.innerHTML = '<div style="text-align:center;color:var(--muted);padding:14px;font-size:12px;">No punches today</div>';
        } else {
          feedEl.replaceChildren(...dayLogs.slice(0, 6).map(l => {
            const item = makeEl('div', 'feed-item');
            const metaInfo = ACTIONS_META.find(a => a[0] === l.action);
            item.style.setProperty('--tone', metaInfo ? metaInfo[2] : '#64748b');
            const main = makeEl('div', 'feed-main');
            main.append(makeEl('div', 'feed-name', l.name), makeEl('div', 'feed-sub', `${l.empId} • ${l.dept}${l.note ? ' • Manual' : ''}`));
            const meta = makeEl('div', 'feed-meta');
            meta.append(makeEl('span', 'badge ' + badgeClass(l.action, l.exitReason), l.action), makeEl('div', 'feed-time', l.timestamp));
            const del = makeEl('button', 'del-btn', '×');
            del.onclick = () => {
              const rest = dayLogs.filter(x => x.empId === l.empId && x !== l);
              if (checkSequence(rest)) { setBanner('Pehle is ke baad wali entry delete karein', false); return; }
              if (!confirm(`${l.name} ki ${l.action} entry delete karein?`)) return;
              logs = logs.filter(x => x !== l);
              saveState();
              renderAll(true);
            };
            const initials = (l.name || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
            item.append(makeEl('span', 'feed-avatar', initials), main, meta, del);
            return item;
          }));
        }
      } else {
        feedEl.innerHTML = dayLogs.length === 0
          ? '<div style="text-align:center;color:var(--muted);padding:14px;font-size:12px;">No punches for selected date</div>'
          : dayLogs.slice(0, 8).map(l => `
              <div class="feed-item">
                <div>
                  <div class="feed-name">${l.name}</div>
                  <div class="feed-sub">${l.empId} &bull; ${l.dept}</div>
                </div>
                <div class="feed-right">
                  <span class="badge ${badgeClass(l.action, l.exitReason)}">${l.action}</span>
                  <div class="feed-time">${l.timestamp}</div>
                </div>
              </div>
            `).join('');
      }
    }

    if ($('reportTableBody')) {
      if (activeFilter === 'absent') {
        const absentees = list.filter(x => x.status === 'absent' && (!q || x.emp.name.toLowerCase().includes(q) || x.emp.id.toLowerCase().includes(q) || x.emp.dept.toLowerCase().includes(q)));
        $('reportTableBody').innerHTML = absentees.length === 0
          ? '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No absent employees found</td></tr>'
          : absentees.map(x => `<tr><td>${x.emp.id}</td><td>${formatDisplayDate(d)}</td><td>${x.emp.name}</td><td>${x.emp.dept}</td><td><span class="badge absent">Absent</span></td><td>--</td><td>-</td></tr>`).join('');
      } else {
        let rows = dayLogs;
        if (activeFilter === 'working') rows = rows.filter(l => ['Clock In', 'Break Out', 'Gate In'].includes(l.action));
        else if (activeFilter === 'break') rows = rows.filter(l => l.action === 'Break');
        else if (activeFilter === 'out') rows = rows.filter(l => l.action === 'Clock Out');
        else if (activeFilter === 'late') rows = rows.filter(l => l.lateIn === 'LATE');
        else if (activeFilter === 'gateout') rows = rows.filter(l => l.action === 'Gate Out');
        if (q) rows = rows.filter(l => l.name.toLowerCase().includes(q) || l.empId.toLowerCase().includes(q) || l.dept.toLowerCase().includes(q) || l.action.toLowerCase().includes(q));
        $('reportTableBody').innerHTML = rows.length === 0
          ? '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No records found</td></tr>'
          : rows.map(l => `<tr><td>${l.empId}</td><td>${formatDisplayDate(l.date)}</td><td>${l.name}</td><td>${l.dept}</td><td><span class="badge ${badgeClass(l.action, l.exitReason)}">${l.action}</span></td><td>${l.timestamp}</td><td>${l.exitReason}</td></tr>`).join('');
      }
    }
    syncFilterUI();
    updateNetUI();
  }

  function normalizeSheetLogs(payload) {
    const rawRows = Array.isArray(payload) ? payload : (payload && (payload.records || payload.logs || payload.attendance || payload.rows)) || [];
    if (!Array.isArray(rawRows)) return null;
    return rawRows.map((r, idx) => {
      const empId = normalizeId(r.empId || r['QR / EMP ID'] || r.id || '');
      const emp = employees.find(e => e.id === empId);
      const dateIso = parseDateToISO(r.date || r['Date'] || todayISO());
      const action = String(r.action || r['Action'] || 'Clock In').trim();
      const timestamp = String(r.timestamp || r.time || r['Timestamp'] || '09:00 AM').trim();
      const lateRaw = String(r.lateIn || r['Late In?'] || '').toUpperCase();
      return {
        uid: r.uid || `sheet-${dateIso}-${empId}-${idx}`,
        stamp: Date.now() - idx,
        empId,
        date: dateIso,
        name: String(r.name || r['Employee Name'] || (emp && emp.name) || empId).trim(),
        dept: String(r.dept || r['Department / Section'] || (emp && emp.dept) || 'General').trim(),
        action,
        timestamp,
        time24: String(r.time24 || '').trim(),
        exitReason: String(r.exitReason || r.reason || r['Exit Reason'] || '-').trim() || '-',
        note: String(r.note || r.notes || '').trim(),
        lateIn: lateRaw.includes('LATE') ? 'LATE' : 'On Time',
        lateMins: Number(r.lateMins || r['Late Minutes'] || 0) || 0
      };
    }).filter(row => row.empId);
  }

  function normalizeSheetEmployees(payload) {
    const raw = (payload && (payload.employees || payload.staff)) || null;
    if (!Array.isArray(raw)) return null;
    return raw.map(e => ({
      id: normalizeId(e.id || e.empId || e['QR / EMP ID'] || ''),
      name: String(e.name || e['Employee Name'] || '').trim(),
      fatherName: String(e.fatherName || e['Father Name'] || '').trim(),
      dept: String(e.dept || e['Department / Section'] || 'General').trim(),
      role: String(e.designation || e.role || 'Operator').trim(),
      phone: String(e.phone || e['Phone Number'] || '').trim(),
      cnic: String(e.cnic || e['CNIC'] || '').trim(),
      status: String(e.status || '').trim()
    })).filter(e => e.id && e.name && isEmployeeActive(e));
  }

  async function pullSheetAttendance(silent = true) {
    if (!scriptUrl || !navigator.onLine || isPulling) return;
    isPulling = true;
    try {
      const sep = scriptUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${scriptUrl}${sep}action=attendance&t=${Date.now()}`, { cache: 'no-store' });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) { return; }

      if (Array.isArray(data.departments) && data.departments.length > 0) {
        departments = data.departments.map(d => String(d || '').trim()).filter(Boolean);
        populateDeptDropdown();
      }

      const sheetStaff = normalizeSheetEmployees(data);
      if (sheetStaff) employees = sheetStaff;

      const parsed = normalizeSheetLogs(data);
      if (parsed) {
        const queuedIds = new Set(offlineQueue.map(q => q.uid));
        const localPending = logs.filter(l => queuedIds.has(l.uid));
        logs = [...localPending, ...parsed.slice().reverse()];
      }
      saveState();
      populateDeptDropdown();
      renderStaff();
      renderAll(true);
      if (!silent) showToast('Live sheet synced');
    } catch (e) {
      if (!silent) showToast('Sheet read unavailable');
    } finally {
      isPulling = false;
    }
  }

  function recordPunch(rawId, overrideAction, overrideTime24, overrideReason, note = '') {
    const cleanId = normalizeId(rawId);
    const act = overrideAction || selectedAction;
    if (!act) { showToast('Select an action first'); return false; }
    const emp = employees.find(e => e.id.toUpperCase() === cleanId);
    if (!emp || !isEmployeeActive(emp)) {
      setBanner(`Employee active nahi hai: ${cleanId}`, false);
      showToast(`Employee active nahi hai: ${cleanId}`);
      return false;
    }

    const now = new Date();
    const time24 = overrideTime24 || dateToHHMM(now);
    const timestamp = overrideTime24 ? hhmmTo12(overrideTime24) : formatTime12(now);
    const exitReason = act === 'Gate Out' ? (overrideReason || selectedExitReason) : '-';
    const minsNow = hhmmToMins(time24, now.getHours() * 60 + now.getMinutes());
    const shiftStart = hhmmToMins(shiftTiming.start, 540);
    const isLate = act === 'Clock In' && minsNow > shiftStart;

    const rec = {
      uid: 'p-' + Date.now(), empId: emp.id, date: todayISO(), name: emp.name, dept: emp.dept,
      action: act, timestamp, time24, stamp: Date.now(), mode: navigator.onLine ? 'Online' : 'Offline',
      exitReason, note: note || '', lateIn: isLate ? 'LATE' : 'On Time', lateMins: isLate ? minsNow - shiftStart : 0
    };

    if (isMobileUI) {
      const mine = logs.filter(l => l.date === rec.date && l.empId === emp.id);
      const old = note && /^Clock/.test(act) ? mine.find(p => p.action === act) : null;
      const next = [...mine.filter(p => p !== old), rec];
      const problem = checkSequence(next);
      if (problem) { setBanner(`${emp.name}: ${problem}`, false); return false; }
      if (old) {
        if (!confirm(`${emp.name} ka ${act} ${old.timestamp} par hai. ${timestamp} se badal dein?`)) return false;
        logs = logs.filter(p => p !== old);
      }
    }

    logs.unshift(rec);
    if (scriptUrl) offlineQueue.push(rec);
    lastRecordedUid = rec.uid;
    saveState();
    renderAll(true);

    setBanner(`${emp.name}: ${act}`, true, timestamp);
    if ($('adjustTimeInput')) $('adjustTimeInput').value = rec.time24;
    if ($('adjustBar')) $('adjustBar').classList.add('open');
    if ($('manualQrInput')) $('manualQrInput').value = '';
    if ($('codeInput')) $('codeInput').value = '';
    if (navigator.onLine && scriptUrl) syncOfflineQueue(false);
    return true;
  }

  document.querySelectorAll('.adjust-controls [data-mins]').forEach(btn => {
    btn.addEventListener('click', () => {
      const delta = parseInt(btn.dataset.mins, 10);
      const cur = hhmmToMins($('adjustTimeInput').value, new Date().getHours() * 60 + new Date().getMinutes());
      const next = (cur + delta + 1440) % 1440;
      $('adjustTimeInput').value = `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
    });
  });

  if ($('adjustSaveBtn')) {
    $('adjustSaveBtn').addEventListener('click', () => {
      if (!lastRecordedUid) return;
      const hhmm = $('adjustTimeInput').value;
      if (!hhmm) return;
      const rec = logs.find(x => x.uid === lastRecordedUid);
      if (!rec) return;
      rec.time24 = hhmm;
      rec.timestamp = hhmmTo12(hhmm);
      const shiftStart = hhmmToMins(shiftTiming.start, 540);
      const mins = hhmmToMins(hhmm, 0);
      rec.lateIn = (rec.action === 'Clock In' && mins > shiftStart) ? 'LATE' : 'On Time';
      rec.lateMins = rec.lateIn === 'LATE' ? mins - shiftStart : 0;
      saveState();
      renderAll(true);
      if ($('lastScanTime')) $('lastScanTime').textContent = rec.timestamp;
      showToast(`Time updated: ${rec.timestamp}`);
    });
  }

  function showCameraBox(show) {
    if ($('cameraActive')) $('cameraActive').style.display = show ? 'block' : 'none';
    if ($('cameraBox')) $('cameraBox').classList.toggle('open', show);
  }

  async function startCamera() {
    showCameraBox(true);
    const camLabel = $('camModeText') || $('camText');
    if (camLabel) camLabel.textContent = isMobileUI ? `Scan: ${selectedAction || 'QR'}` : `Scanning: ${selectedAction || 'QR'}`;
    if (typeof Html5Qrcode === 'undefined') {
      if (isMobileUI) setBanner('Scanner load nahi hua, internet check karein', false);
      showCameraBox(false);
      return;
    }
    try {
      if (!html5QrScanner) html5QrScanner = new Html5Qrcode('qr-reader');
      if (isScanning) return;
      await html5QrScanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: isMobileUI ? 150 : { width: 170, height: 170 } },
        (txt) => {
          const id = normalizeId(txt);
          if (isMobileUI) {
            stopCamera();
            recordPunch(id);
            return;
          }
          const key = `${id}_${selectedAction || ''}`;
          if (key === lastScannedKey && (Date.now() - lastScanLock) < 60000) return;
          lastScannedKey = key;
          lastScanLock = Date.now();
          recordPunch(id);
        },
        () => {}
      );
      isScanning = true;
    } catch (e) {
      showCameraBox(false);
      if (isMobileUI) setBanner('Camera on nahi hua, permission check karein', false);
    }
  }

  async function stopCamera() {
    if (html5QrScanner && isScanning) {
      try { await html5QrScanner.stop(); } catch (e) {}
      isScanning = false;
    }
    showCameraBox(false);
  }

  async function syncOfflineQueue(showFeedback = true) {
    const btn = $('syncPill');
    if (btn) btn.classList.add('spin');
    if (isSyncing || !scriptUrl || !navigator.onLine) {
      setTimeout(() => { if (btn) btn.classList.remove('spin'); }, 500);
      if (showFeedback) showToast(offlineQueue.length === 0 ? 'Cloud up to date' : 'Offline - queued');
      return;
    }
    isSyncing = true;
    const batch = offlineQueue.slice();
    try {
      if (batch.length > 0) {
        await fetch(scriptUrl, {
          method: 'POST', mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ action: 'batchAttendance', records: batch })
        });
        const ids = new Set(batch.map(r => r.uid));
        offlineQueue = offlineQueue.filter(r => !ids.has(r.uid));
        saveState();
      }
      await pullSheetAttendance(!showFeedback);
    } catch (e) {
      if (showFeedback) showToast('Sync failed');
    }
    isSyncing = false;
    if (btn) btn.classList.remove('spin');
    updateNetUI();
  }

  function selectMobileAction(name) {
    selectedAction = name;
    document.querySelectorAll('.act-card').forEach(b => b.classList.toggle('active', b.dataset.action === name));
    if ($('reasonBox')) $('reasonBox').classList.toggle('open', name === 'Gate Out');
    if ($('camText')) $('camText').textContent = 'Scan: ' + name;
  }

  if (isMobileUI) {
    ACTIONS_META.forEach(([name, cls]) => {
      const b = makeEl('button', 'act-card ' + cls);
      b.type = 'button';
      b.dataset.action = name;
      b.append(makeEl('span', 'act-dot'), name);
      b.onclick = () => {
        const same = isScanning && selectedAction === name;
        selectMobileAction(name);
        same ? stopCamera() : startCamera();
      };
      $('actions').append(b);
      if ($('mAction')) $('mAction').append(new Option(name, name));
    });
    if ($('mAction')) {
      $('mAction').prepend(new Option('Section chunein', '', true, true));
      $('mAction').onchange = () => {
        if ($('mGate')) $('mGate').hidden = $('mAction').value !== 'Gate Out';
      };
    }
    selectMobileAction(selectedAction);
  } else {
    document.querySelectorAll('.act-card').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.action;
        document.querySelectorAll('.act-card').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedAction = act;
        if ($('reasonBox')) $('reasonBox').style.display = act === 'Gate Out' ? 'block' : 'none';
        if (isScanning && $('camModeText')) $('camModeText').textContent = `Scanning: ${act}`;
      });
    });
  }

  const camToggleBtn = $('toggleCamBtn') || $('camBtn');
  if (camToggleBtn) camToggleBtn.addEventListener('click', () => isScanning ? stopCamera() : startCamera());
  const camStopBtn = $('stopCamBtn') || $('stopBtn');
  if (camStopBtn) camStopBtn.addEventListener('click', stopCamera);

  if ($('reasonPersonalBtn')) {
    $('reasonPersonalBtn').addEventListener('click', () => {
      selectedExitReason = 'Personal';
      $('reasonPersonalBtn').className = 'reason-btn active-personal';
      $('reasonFactoryBtn').className = 'reason-btn';
    });
  }
  if ($('reasonFactoryBtn')) {
    $('reasonFactoryBtn').addEventListener('click', () => {
      selectedExitReason = 'Factory Work';
      $('reasonFactoryBtn').className = 'reason-btn active-factory';
      $('reasonPersonalBtn').className = 'reason-btn';
    });
  }
  document.querySelectorAll('.reason-btn[data-reason]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedExitReason = btn.dataset.reason;
      document.querySelectorAll('.reason-btn[data-reason]').forEach(x => {
        x.className = 'reason-btn' + (x === btn ? (selectedExitReason === 'Personal' ? ' active-personal' : ' active-factory') : '');
      });
    });
  });

  if ($('verifyBtn')) {
    $('verifyBtn').addEventListener('click', () => {
      if (!selectedAction) {
        selectedAction = 'Clock In';
        const btn = document.querySelector('.act-card[data-action="Clock In"]');
        if (btn) btn.classList.add('active');
      }
      recordPunch($('manualQrInput').value);
    });
  }
  if ($('manualQrInput')) $('manualQrInput').addEventListener('keydown', e => { if (e.key === 'Enter' && $('verifyBtn')) $('verifyBtn').click(); });

  const submitMobileCode = () => {
    const code = $('codeInput').value.trim();
    if (code && recordPunch(code)) stopCamera();
  };
  if ($('submitBtn')) $('submitBtn').addEventListener('click', submitMobileCode);
  if ($('codeInput')) $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') submitMobileCode(); });

  if ($('manualBtn') && $('manualForm')) {
    const closeManual = () => {
      $('manualForm').reset();
      if ($('mGate')) $('mGate').hidden = true;
      $('manualForm').classList.remove('open');
      if ($('manualSign')) $('manualSign').textContent = '+';
    };
    $('manualBtn').addEventListener('click', () => {
      if ($('manualForm').classList.contains('open')) return closeManual();
      stopCamera();
      $('manualForm').classList.add('open');
      if ($('manualSign')) $('manualSign').textContent = '−';
      if ($('mTime')) $('mTime').value = dateToHHMM(new Date());
    });
    $('manualForm').addEventListener('submit', e => {
      e.preventDefault();
      const note = $('mNote').value.trim();
      if (!note) return setBanner('Wajah likhna zaroori hai', false);
      if ($('mTime').value > dateToHHMM(new Date())) return setBanner('Aane wala time nahi likh sakte', false);
      if (recordPunch($('mCode').value, $('mAction').value, $('mTime').value, $('mGate') ? $('mGate').value : 'Personal', note)) closeManual();
    });
  }

  if ($('searchInput')) $('searchInput').addEventListener('input', () => renderAll(true));
  if (dateFilterEl) dateFilterEl.addEventListener('change', () => renderAll(true));

  document.querySelectorAll('.filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      totalStaffSelected = false;
      setActiveFilter(pill.dataset.filter);
    });
  });

  function openMobileModal(kind) {
    const statusMap = getStatusMap(todayISO());
    const filtered = employees.filter(e => {
      if (!isEmployeeActive(e)) return false;
      if (kind === 'staff') return true;
      const s = statusMap[e.id] ? statusMap[e.id].status : 'absent';
      if (kind === 'present') return s !== 'absent';
      if (kind === 'absent') return s === 'absent';
      return true;
    });
    if ($('modalTitle')) $('modalTitle').textContent = { staff: 'Master Staff', total: 'Total', present: 'Present', absent: 'Absent' }[kind] || 'Staff';
    if ($('staffForm')) $('staffForm').style.display = kind === 'staff' ? 'flex' : 'none';
    if ($('modalList')) {
      $('modalList').replaceChildren(...filtered.map(s => {
        const row = makeEl('div', 'm-row');
        row.append(makeEl('span', 'feed-name', s.name), makeEl('span', 'feed-sub', `${s.id} • ${s.dept}`));
        if (kind === 'staff') {
          const del = makeEl('button', 'btn-danger', 'Remove');
          del.onclick = () => {
            if (!confirm(`${s.name} ko remove karein?`)) return;
            employees = employees.filter(x => x !== s);
            saveState();
            renderAll(true);
            openMobileModal(kind);
          };
          row.append(del);
        }
        return row;
      }));
    }
    if ($('modal')) $('modal').classList.add('open');
  }

  document.querySelectorAll('[data-kpi]').forEach(card => {
    card.addEventListener('click', (e) => {
      e.preventDefault();
      const kpi = card.dataset.kpi;
      if (isMobileUI) { openMobileModal(kpi); return; }
      if (kpi !== 'total') {
        totalStaffSelected = false;
        if (activeFilter === kpi) {
          setActiveFilter('all');
        } else {
          setActiveFilter(kpi);
        }
        return;
      }
      totalStaffSelected = !totalStaffSelected;
      syncFilterUI();
      if (!totalStaffSelected) return;
      const d = dateFilterEl ? (dateFilterEl.value || todayISO()) : todayISO();
      const statusMap = getStatusMap(d);
      const activeItems = employees
        .filter(isEmployeeActive)
        .map(e => statusMap[e.id] || { emp: e, status: 'absent', lastAction: 'Not Arrived' });
      if ($('kpiModalTitle')) $('kpiModalTitle').textContent = `Active Staff (${activeItems.length})`;
      if ($('kpiModalBody')) {
        $('kpiModalBody').innerHTML = activeItems.length === 0
          ? '<div style="text-align:center;color:var(--muted);padding:14px;font-size:12px;">No active employees found</div>'
          : activeItems.map(x => `<div class="m-row"><div><strong>${x.emp.name}</strong><div style="font-size:11px;color:var(--muted);">${x.emp.id} &bull; ${x.emp.dept}</div></div><span class="badge ${x.status}">${x.lastAction}</span></div>`).join('');
      }
      if ($('kpiModal')) $('kpiModal').classList.add('open');
    });
  });

  function renderStaff() {
    if (!$('staffListContainer')) return;
    const activeList = employees.filter(isEmployeeActive);
    $('staffListContainer').innerHTML = activeList.length === 0
      ? '<div style="text-align:center;color:var(--muted);padding:12px;font-size:12px;">No active employees found</div>'
      : activeList.map(e => `<div class="m-row"><div><strong>${e.name}</strong> (${e.id})<div style="font-size:11px;color:var(--muted);">${e.dept}${e.role ? ' &bull; ' + e.role : ''}</div></div><span class="badge working">Active</span></div>`).join('');
  }
  if ($('openStaffBtn')) $('openStaffBtn').addEventListener('click', () => { populateDeptDropdown(); renderStaff(); $('staffModal').classList.add('open'); });
  if ($('staffBtn')) $('staffBtn').addEventListener('click', () => openMobileModal('staff'));
  if ($('addStaffForm')) {
    $('addStaffForm').addEventListener('submit', async e => {
      e.preventDefault();
      const name = ($('newEmpName') ? $('newEmpName').value.trim() : '');
      const fatherName = ($('newEmpFather') ? $('newEmpFather').value.trim() : '');
      const dept = ($('newEmpDept') ? $('newEmpDept').value.trim() : '');
      const role = ($('newEmpRole') ? $('newEmpRole').value.trim() : '') || 'Operator';
      const phone = ($('newEmpPhone') ? $('newEmpPhone').value.trim() : '');
      const cnic = ($('newEmpCnic') ? $('newEmpCnic').value.trim() : '');
      if (!name || !dept) return;
      const newEmp = { id: getNextEmpId(), name, fatherName, dept, role, phone, cnic, status: 'Active' };
      employees.push(newEmp);
      saveState();
      e.target.reset();
      populateDeptDropdown();
      renderStaff();
      renderAll(true);
      if (navigator.onLine && scriptUrl) {
        try {
          await fetch(scriptUrl, {
            method: 'POST', mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ action: 'addEmployee', employee: newEmp })
          });
          showToast(`Added: ${newEmp.name}`);
        } catch (err) {
          showToast('Saved locally');
        }
      } else {
        showToast(`Added: ${newEmp.name}`);
      }
    });
  }
  if ($('staffForm')) {
    $('staffForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = normalizeId($('sId').value);
      if (employees.some(s => s.id === id)) return alert('Yeh Employee Code pehle se hai');
      employees.push({ id, name: $('sName').value.trim(), dept: $('sDept').value.trim(), role: 'Operator', status: 'Active' });
      saveState();
      renderAll(true);
      e.target.reset();
      openMobileModal('staff');
    });
  }

  if ($('openSettingsBtn')) {
    $('openSettingsBtn').addEventListener('click', () => {
      if ($('scriptUrlInput')) $('scriptUrlInput').value = scriptUrl;
      $('settingsModal').classList.add('open');
    });
  }
  if ($('saveSettingsBtn')) {
    $('saveSettingsBtn').addEventListener('click', () => {
      shiftTiming.start = $('shiftStartInput').value || '09:00';
      shiftTiming.end = $('shiftEndInput').value || '18:00';
      scriptUrl = $('scriptUrlInput').value.trim() || DEFAULT_SCRIPT_URL;
      saveState();
      updateTimingUI();
      renderAll(true);
      $('settingsModal').classList.remove('open');
      showToast('Settings saved');
    });
  }
  if ($('manualSyncBtn')) $('manualSyncBtn').addEventListener('click', () => syncOfflineQueue(true));
  if ($('syncPill')) $('syncPill').addEventListener('click', () => syncOfflineQueue(true));
  if ($('resetDemoBtn')) {
    $('resetDemoBtn').addEventListener('click', () => {
      employees = [];
      departments = [];
      logs = [];
      offlineQueue = [];
      saveState();
      populateDeptDropdown();
      renderStaff();
      renderAll(true);
      pullSheetAttendance(false);
      showToast('Cache cleared, syncing sheet');
    });
  }
  document.querySelectorAll('[data-close]').forEach(closeEl => {
    closeEl.addEventListener('click', () => {
      if (closeEl.dataset.close) {
        const modal = $(closeEl.dataset.close);
        if (modal) modal.classList.remove('open');
        if (closeEl.dataset.close === 'kpiModal') {
          totalStaffSelected = false;
          syncFilterUI();
        }
      } else if ($('modal')) {
        $('modal').classList.remove('open');
      }
    });
  });

  if ($('exportExcelBtn')) {
    $('exportExcelBtn').addEventListener('click', () => {
      const d = dateFilterEl ? (dateFilterEl.value || todayISO()) : todayISO();
      const rows = logs.filter(l => l.date === d);
      const html = `<table><thead><tr><th>QR / EMP ID</th><th>Date</th><th>Employee Name</th><th>Department</th><th>Action</th><th>Timestamp</th><th>Exit Reason</th></tr></thead><tbody>${rows.map(l => `<tr><td>${l.empId}</td><td>${formatDisplayDate(l.date)}</td><td>${l.name}</td><td>${l.dept}</td><td>${l.action}</td><td>${l.timestamp}</td><td>${l.exitReason}</td></tr>`).join('')}</tbody></table>`;
      const blob = new Blob([`\ufeff<html><head><meta charset="utf-8"></head><body>${html}</body></html>`], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `Trescon_Attendance_${d}.xls`;
      a.click();
      showToast('Excel exported');
    });
  }
  if ($('exportBtn')) {
    $('exportBtn').addEventListener('click', () => {
      const rows = [['Date', 'Code', 'Name', 'Dept', 'Action', 'Time', 'Gate Reason', 'Manual Note'],
        ...logs.map(p => [p.date, p.empId, p.name, p.dept, p.action, p.timestamp, p.exitReason || '', p.note || ''])];
      const csv = rows.map(r => r.map(v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `attendance-${todayISO()}.csv`;
      a.click();
      showToast('CSV exported');
    });
  }
  if ($('printBtn')) $('printBtn').addEventListener('click', () => window.print());
  if (isMobileUI) document.addEventListener('visibilitychange', () => document.hidden ? stopCamera() : renderAll(true));

  populateDeptDropdown();
  renderAll(true);
  updateLiveClock();
  setInterval(updateLiveClock, 1000);
  pullSheetAttendance(true);
  setInterval(() => pullSheetAttendance(true), 30000);
})();
