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
    DELETED: 'trescon_qr_deleted_keys_v1',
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

  const isMobileUI = Boolean($('actions') && ($('noQrToggle') || $('qrModePanel')) && ($('banner') || $('lastScanBanner')));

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
  function time12To24(ts) {
    const m = String(ts || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
    if (!m) return '';
    let h = parseInt(m[1], 10);
    const ap = m[3].toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m[2]}`;
  }
  function normTime(ts) {
    return String(ts || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }
  function makeEntryKey(empId, dateIso, action, timestamp) {
    return `${normalizeId(empId)}|${parseDateToISO(dateIso)}|${String(action || '').trim().toLowerCase()}|${normTime(timestamp)}`;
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
  let deletedKeys = new Set(JSON.parse(localStorage.getItem(KEYS.DELETED) || '[]'));
  let scriptUrl = localStorage.getItem(KEYS.URL) || DEFAULT_SCRIPT_URL;
  let shiftTiming = JSON.parse(localStorage.getItem(KEYS.SHIFT) || 'null') || { start: '09:00', end: '18:00' };
  let uiZoom = parseFloat(localStorage.getItem(KEYS.ZOOM) || '1') || 1;

  let selectedAction = isMobileUI ? 'Clock In' : null;
  let selectedExitReason = 'Personal';
  let selectedBulkIds = new Set();
  let activeFilter = 'all';
  let totalStaffSelected = false;
  let html5QrScanner = null;
  let isScanning = false;
  let isSyncing = false;
  let isPulling = false;
  let lastRenderSig = '';

  function saveState() {
    localStorage.setItem(KEYS.EMPLOYEES, JSON.stringify(employees));
    localStorage.setItem(KEYS.DEPARTMENTS, JSON.stringify(departments));
    localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
    localStorage.setItem(KEYS.QUEUE, JSON.stringify(offlineQueue));
    localStorage.setItem(KEYS.DELETED, JSON.stringify(Array.from(deletedKeys).slice(-300)));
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

  function setBanner(text, ok, time = '', autoReset = false) {
    const banner = $('lastScanBanner') || $('banner');
    const bText = $('lastScanText') || $('bannerText');
    const bTime = $('lastScanTime') || $('bannerTime');
    if (banner) banner.classList.toggle('error', !ok);
    if (bText) bText.textContent = text;
    if (bTime) bTime.textContent = time;
    beep(ok);
    clearTimeout(setBanner._timer);
    if (autoReset && isMobileUI) {
      setBanner._timer = setTimeout(() => {
        if (banner) banner.classList.remove('error');
        if (bText) bText.textContent = 'Tap any button above to scan';
        if (bTime) bTime.textContent = '';
      }, 2800);
    }
  }

  function checkSequence(list) {
    const byTime = (a, b) => (a.time24 || time12To24(a.timestamp) || '').localeCompare(b.time24 || time12To24(b.timestamp) || '') || (a.stamp || 0) - (b.stamp || 0);
    let clockInCount = 0;
    let clockOutCount = 0;
    let onBreak = false;
    let gateOut = false;

    for (const p of [...list].sort(byTime)) {
      const a = String(p.action || '').trim();
      if (a === 'Clock In') {
        if (clockInCount >= 1) return 'Aaj ka Clock In pehle hi ho chuka hai';
        clockInCount = 1;
        continue;
      }
      if (clockInCount === 0) return 'Pehle Clock In karein';
      if (clockOutCount >= 1) return 'Clock Out ke baad entry nahi ho sakti';

      if (a === 'Break') {
        if (gateOut) return 'Pehle Gate In karein';
        if (onBreak) return 'Break pehle se chal raha hai';
        onBreak = true;
      } else if (a === 'Break Out') {
        if (!onBreak) return 'Pehle Break karein';
        onBreak = false;
      } else if (a === 'Gate Out') {
        if (onBreak) return 'Pehle Break Out karein';
        if (gateOut) return 'Gate Out pehle se hai, pehle Gate In karein';
        gateOut = true;
      } else if (a === 'Gate In') {
        if (!gateOut) return 'Pehle Gate Out karein';
        gateOut = false;
      } else if (a === 'Clock Out') {
        if (onBreak) return 'Pehle Break Out karein';
        if (gateOut) return 'Pehle Gate In karein';
        clockOutCount = 1;
      }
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
    totalStaffSelected = false;
    lastRenderSig = '';
    syncFilterUI();
    renderAll(true);
  }

  document.querySelectorAll('.filter-pill').forEach(pill => {
    pill.addEventListener('click', () => setActiveFilter(pill.dataset.filter || 'all'));
  });

  if (!isMobileUI) {
    document.querySelectorAll('.kpi-card[data-kpi]').forEach(card => {
      card.addEventListener('click', () => {
        const kpi = card.dataset.kpi;
        if (kpi === 'total') {
          totalStaffSelected = !totalStaffSelected;
          activeFilter = 'all';
          lastRenderSig = '';
          syncFilterUI();
          renderAll(true);
        } else {
          setActiveFilter(kpi);
        }
      });
    });
  }

  if ($('searchInput')) $('searchInput').addEventListener('input', () => renderAll(true));
  if (dateFilterEl) dateFilterEl.addEventListener('change', () => renderAll(true));

  async function sendDeleteToSheet(rec) {
    const key = makeEntryKey(rec.empId, rec.date, rec.action, rec.timestamp);
    deletedKeys.add(key);
    const payload = {
      type: 'deleteAttendance',
      uid: 'del-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      record: { empId: rec.empId, date: rec.date, action: rec.action, timestamp: rec.timestamp }
    };
    offlineQueue.push(payload);
    saveState();
    updateNetUI();
    if (navigator.onLine && scriptUrl) {
      try {
        await fetch(scriptUrl, {
          method: 'POST', mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ action: 'deleteAttendance', record: payload.record })
        });
        offlineQueue = offlineQueue.filter(q => q.uid !== payload.uid);
        saveState();
        updateNetUI();
      } catch (e) {}
    }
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
          feedEl.innerHTML = '<div style="text-align:center;color:var(--muted);padding:12px;font-size:12px;">No punches today</div>';
        } else {
          feedEl.replaceChildren(...dayLogs.map(l => {
            const item = makeEl('div', 'feed-item');
            const metaInfo = ACTIONS_META.find(a => a[0] === l.action);
            item.style.setProperty('--tone', metaInfo ? metaInfo[2] : '#64748b');
            const main = makeEl('div', 'feed-main');
            main.append(makeEl('div', 'feed-name', l.name), makeEl('div', 'feed-sub', `${l.empId} • ${l.dept}${l.note ? ' • ' + l.note : ''}`));
            const meta = makeEl('div', 'feed-meta');
            const actionLabel = l.action || 'Clock In';
            meta.append(makeEl('span', 'badge ' + badgeClass(actionLabel, l.exitReason), actionLabel), makeEl('div', 'feed-time', l.timestamp));
            const del = makeEl('button', 'del-btn', '×');
            del.type = 'button';
            del.onclick = async () => {
              const rest = logs.filter(x => x.date === l.date && x.empId === l.empId && x !== l);
              if (checkSequence(rest)) { setBanner('Pehle is ke baad wali entry delete karein', false, '', false); return; }
              if (!confirm(`${l.name} ki ${actionLabel} entry delete karein?`)) return;
              logs = logs.filter(x => x !== l);
              offlineQueue = offlineQueue.filter(q => q.uid !== l.uid);
              saveState();
              renderAll(true);
              await sendDeleteToSheet(l);
              showToast('Entry deleted');
            };
            const initials = (l.name || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
            item.append(makeEl('span', 'feed-avatar', initials), main, meta, del);
            return item;
          }));
        }
      } else {
        feedEl.innerHTML = dayLogs.length === 0
          ? '<div style="text-align:center;color:var(--muted);padding:14px;font-size:12px;">No punches for selected date</div>'
          : dayLogs.slice(0, 12).map(l => `<div class="feed-item"><div><div class="feed-name">${l.name}</div><div class="feed-sub">${l.empId} &bull; ${l.dept}</div></div><div class="feed-right"><span class="badge ${badgeClass(l.action, l.exitReason)}">${l.action}</span><div class="feed-time">${l.timestamp}</div></div></div>`).join('');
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

  function renderBulkList() {
    const listEl = $('bulkList');
    if (!listEl) return;
    const q = $('bulkSearch') ? $('bulkSearch').value.trim().toLowerCase() : '';
    const active = employees.filter(isEmployeeActive).filter(e =>
      !q || e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q) || (e.dept || '').toLowerCase().includes(q)
    );
    if (active.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;color:var(--muted);padding:10px;font-size:11.5px;">No matching employees</div>';
    } else {
      listEl.replaceChildren(...active.map(e => {
        const row = makeEl('label', 'bulk-item');
        const info = makeEl('div');
        info.append(makeEl('div', 'feed-name', `${e.id} • ${e.name}`), makeEl('div', 'feed-sub', `${e.dept} • ${e.role || 'Operator'}`));
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = selectedBulkIds.has(e.id);
        cb.onchange = () => { cb.checked ? selectedBulkIds.add(e.id) : selectedBulkIds.delete(e.id); updateBulkCount(); };
        row.append(info, cb);
        return row;
      }));
    }
    updateBulkCount();
  }
  function updateBulkCount() {
    if ($('bulkCount')) $('bulkCount').textContent = `${selectedBulkIds.size} selected`;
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
        empId, date: dateIso,
        name: String(r.name || r['Employee Name'] || (emp && emp.name) || empId).trim(),
        dept: String(r.dept || r['Department / Section'] || (emp && emp.dept) || 'General').trim(),
        action, timestamp,
        time24: String(r.time24 || time12To24(timestamp) || '').trim(),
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
      const data = JSON.parse(await res.text());
      if (Array.isArray(data.departments) && data.departments.length > 0) {
        departments = data.departments.map(d => String(d || '').trim()).filter(Boolean);
        populateDeptDropdown();
      }
      const sheetStaff = normalizeSheetEmployees(data);
      if (sheetStaff) employees = sheetStaff;

      const parsed = normalizeSheetLogs(data);
      if (parsed) {
        const queuedDeletes = offlineQueue.filter(q => q.type === 'deleteAttendance').map(q => q.record);
        const filteredSheet = parsed.filter(r => {
          const k = makeEntryKey(r.empId, r.date, r.action, r.timestamp);
          if (deletedKeys.has(k)) return false;
          return !queuedDeletes.some(d => makeEntryKey(d.empId, d.date, d.action, d.timestamp) === k);
        });
        const queuedIds = new Set(offlineQueue.filter(q => q.type !== 'deleteAttendance').map(q => q.uid));
        const localPending = logs.filter(l => queuedIds.has(l.uid));
        logs = [...localPending, ...filteredSheet.slice().reverse()];
      }
      saveState();
      populateDeptDropdown();
      renderBulkList();
      renderAll(true);
      if (!silent) showToast('Live sheet synced');
    } catch (e) {
      if (!silent) showToast('Sheet read unavailable');
    } finally {
      isPulling = false;
    }
  }

  function recordPunch(rawId, overrideAction, overrideTime24, overrideReason, note = '', quietBanner = false) {
    const cleanId = normalizeId(rawId);
    const act = overrideAction || selectedAction;
    if (!act) { showToast('Select an action first'); return false; }
    const emp = employees.find(e => e.id.toUpperCase() === cleanId);
    if (!emp || !isEmployeeActive(emp)) {
      if (!quietBanner) setBanner(`Employee active nahi hai: ${cleanId}`, false, '', false);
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
      uid: 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      empId: emp.id, date: todayISO(), name: emp.name, dept: emp.dept,
      action: act, timestamp, time24, stamp: Date.now(), mode: navigator.onLine ? 'Online' : 'Offline',
      exitReason, note: note || '', lateIn: isLate ? 'LATE' : 'On Time', lateMins: isLate ? minsNow - shiftStart : 0
    };

    const mine = logs.filter(l => l.date === rec.date && l.empId === emp.id);
    const problem = checkSequence([...mine, rec]);
    if (problem) {
      if (!quietBanner) setBanner(`${emp.name}: ${problem}`, false, '', false);
      showToast(`${emp.name}: ${problem}`);
      return false;
    }

    deletedKeys.delete(makeEntryKey(emp.id, rec.date, act, timestamp));
    logs.unshift(rec);
    if (scriptUrl) offlineQueue.push(rec);
    saveState();
    renderAll(true);

    if (!quietBanner) setBanner(`${emp.name}: ${act}`, true, timestamp, true);
    if (navigator.onLine && scriptUrl) syncOfflineQueue(false);
    return true;
  }

  function showCameraBox(show) {
    if ($('cameraBox')) $('cameraBox').classList.toggle('open', show);
  }
  async function startCamera() {
    showCameraBox(true);
    if ($('camText')) $('camText').textContent = `Scan: ${selectedAction || 'QR'}`;
    if (typeof Html5Qrcode === 'undefined') {
      setBanner('Scanner load nahi hua', false, '', false);
      return;
    }
    try {
      if (!html5QrScanner) html5QrScanner = new Html5Qrcode('qr-reader');
      if (isScanning) {
        try { await html5QrScanner.stop(); } catch (e) {}
        isScanning = false;
      }
      await html5QrScanner.start(
        { facingMode: 'environment' }, { fps: 10, qrbox: 145 },
        (txt) => { stopCamera(); recordPunch(normalizeId(txt)); }, () => {}
      );
      isScanning = true;
    } catch (e) {
      isScanning = false;
      setBanner(`Camera error: ${selectedAction} ready`, false, '', false);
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
    const deletes = offlineQueue.filter(q => q.type === 'deleteAttendance');
    const batch = offlineQueue.filter(q => q.type !== 'deleteAttendance');
    try {
      for (const d of deletes) {
        await fetch(scriptUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'deleteAttendance', record: d.record }) });
      }
      if (batch.length > 0) {
        await fetch(scriptUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'batchAttendance', records: batch }) });
      }
      offlineQueue = [];
      saveState();
      await pullSheetAttendance(!showFeedback);
    } catch (e) { if (showFeedback) showToast('Sync failed'); }
    isSyncing = false;
    if (btn) btn.classList.remove('spin');
    updateNetUI();
  }

  function selectMobileAction(name) {
    selectedAction = name;
    document.querySelectorAll('.act-card').forEach(b => b.classList.toggle('active', b.dataset.action === name));
    if ($('reasonBox')) $('reasonBox').classList.toggle('open', name === 'Gate Out');
    if ($('camText')) $('camText').textContent = 'Scan: ' + name;
    setBanner(`Selected: ${name} — scanning...`, true, '', false);
  }

  if (isMobileUI) {
    document.querySelectorAll('.act-card[data-action]').forEach((b) => {
      const name = b.dataset.action;
      b.addEventListener('click', () => {
        const same = isScanning && selectedAction === name;
        selectMobileAction(name);
        if (same) {
          stopCamera();
          setBanner('Tap any button above to scan', true, '', false);
        } else {
          startCamera();
        }
      });
    });
    document.querySelectorAll('.act-card').forEach(b => b.classList.toggle('active', b.dataset.action === selectedAction));
    if ($('reasonBox')) $('reasonBox').classList.toggle('open', selectedAction === 'Gate Out');
  }

  if ($('noQrToggle')) {
    $('noQrToggle').addEventListener('click', () => {
      const body = $('noQrBody');
      const arrow = $('noQrArrow');
      if (!body) return;
      const open = !body.classList.contains('open');
      body.classList.toggle('open', open);
      $('noQrToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
      if (arrow) arrow.innerHTML = open ? '&#9652;' : '&#9662;';
      if (open) {
        stopCamera();
        if ($('bulkTime') && !$('bulkTime').value) $('bulkTime').value = dateToHHMM(new Date());
        renderBulkList();
      }
    });
  }

  if ($('stopBtn')) $('stopBtn').addEventListener('click', () => { stopCamera(); setBanner('Tap any button above to scan', true, '', false); });
  document.querySelectorAll('.reason-btn[data-reason]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedExitReason = btn.dataset.reason;
      document.querySelectorAll('.reason-btn[data-reason]').forEach(x => {
        x.className = 'reason-btn' + (x === btn ? (selectedExitReason === 'Personal' ? ' active-personal' : ' active-factory') : '');
      });
    });
  });

  if ($('bulkSearch')) $('bulkSearch').addEventListener('input', renderBulkList);
  if ($('bulkClearBtn')) $('bulkClearBtn').addEventListener('click', () => { selectedBulkIds.clear(); renderBulkList(); });
  if ($('bulkSubmitBtn')) {
    $('bulkSubmitBtn').addEventListener('click', () => {
      if (selectedBulkIds.size === 0) return showToast('Kam az kam 1 employee select karein');
      const timeVal = ($('bulkTime') && $('bulkTime').value) || dateToHHMM(new Date());
      if (timeVal > dateToHHMM(new Date())) return setBanner('Aane wala time nahi likh sakte', false, '', false);
      const noteVal = ($('bulkNote') && $('bulkNote').value.trim()) || 'No QR';
      let okCount = 0;
      Array.from(selectedBulkIds).forEach(id => { if (recordPunch(id, selectedAction, timeVal, selectedExitReason, noteVal, true)) okCount++; });
      selectedBulkIds.clear();
      if ($('bulkNote')) $('bulkNote').value = '';
      renderBulkList();
      if (okCount > 0) { setBanner(`${okCount} employees: ${selectedAction}`, true, hhmmTo12(timeVal), true); showToast(`${okCount} entries saved`); }
    });
  }

  function openMobileModal(kind) {
    populateDeptDropdown();
    const statusMap = getStatusMap(todayISO());
    const filtered = employees.filter(e => {
      if (!isEmployeeActive(e)) return false;
      if (kind === 'staff') return true;
      const s = statusMap[e.id] ? statusMap[e.id].status : 'absent';
      return kind === 'present' ? s !== 'absent' : kind === 'absent' ? s === 'absent' : true;
    });
    if ($('modalTitle')) $('modalTitle').textContent = { staff: 'Master Staff (Active Only)', total: 'Total Staff', present: 'Present Staff', absent: 'Absent Staff' }[kind] || 'Staff';
    if ($('staffForm')) $('staffForm').style.display = kind === 'staff' ? 'flex' : 'none';
    if ($('modalList')) {
      $('modalList').replaceChildren(...filtered.map(s => {
        const row = makeEl('div', 'm-row');
        const meta = makeEl('div', 'staff-meta');
        meta.append(makeEl('span', 'staff-id', s.id), makeEl('span', 'staff-name', s.name), makeEl('span', 'staff-role', `• ${s.role || 'Operator'}`));
        row.append(meta);
        if (kind !== 'staff') {
          const st = statusMap[s.id] ? statusMap[s.id].lastAction : 'Not Arrived';
          const stCls = statusMap[s.id] ? statusMap[s.id].status : 'absent';
          row.append(makeEl('span', 'badge ' + stCls, st));
        }
        return row;
      }));
    }
    if ($('modal')) $('modal').classList.add('open');
  }

  if (isMobileUI) {
    document.querySelectorAll('[data-kpi]').forEach(card => card.addEventListener('click', (e) => { e.preventDefault(); openMobileModal(card.dataset.kpi); }));
  }
  if ($('staffBtn')) $('staffBtn').addEventListener('click', () => openMobileModal('staff'));
  if ($('staffForm')) {
    $('staffForm').addEventListener('submit', async e => {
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
      saveState(); e.target.reset(); renderBulkList(); renderAll(true); openMobileModal('staff');
      if (navigator.onLine && scriptUrl) {
        try { await fetch(scriptUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'addEmployee', employee: newEmp }) }); showToast(`Added: ${newEmp.name}`); } catch (err) { showToast('Saved locally'); }
      } else showToast(`Added: ${newEmp.name}`);
    });
  }

  if ($('settingsBtn') && $('settingsModal')) {
    $('settingsBtn').addEventListener('click', () => {
      updateTimingUI();
      $('settingsModal').classList.add('open');
    });
  }
  if ($('saveShiftBtn')) {
    $('saveShiftBtn').addEventListener('click', () => {
      const start = $('shiftStartInput') ? $('shiftStartInput').value : '09:00';
      const end = $('shiftEndInput') ? $('shiftEndInput').value : '18:00';
      shiftTiming = { start: start || '09:00', end: end || '18:00' };
      saveState();
      updateTimingUI();
      if ($('settingsModal')) $('settingsModal').classList.remove('open');
      showToast('Factory timing saved');
    });
  }

  if ($('syncPill')) $('syncPill').addEventListener('click', () => syncOfflineQueue(true));
  document.querySelectorAll('[data-close]').forEach(closeEl => closeEl.addEventListener('click', () => {
    if ($('modal')) $('modal').classList.remove('open');
    if ($('settingsModal')) $('settingsModal').classList.remove('open');
  }));
  if (isMobileUI) document.addEventListener('visibilitychange', () => document.hidden ? stopCamera() : renderAll(true));

  populateDeptDropdown();
  renderBulkList();
  renderAll(true);
  updateLiveClock();
  setInterval(updateLiveClock, 1000);
  pullSheetAttendance(true);
  setInterval(() => pullSheetAttendance(true), 30000);
})();
