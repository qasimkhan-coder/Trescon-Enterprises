(() => {
  'use strict';

  const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwELLG1gopu3ZXIYP8itYye93ABj-kYTmqimbug9q9Ij3Q_REGaYHpegTvXLay6oZEKdg/exec';
  const DEFAULT_EMPLOYEES = [
    { id: 'EMP-101', name: 'Usman Tariq', dept: 'Leather Dept', role: 'Operator', status: 'Active' },
    { id: 'EMP-102', name: 'Ali Hassan', dept: 'Stitching', role: 'Operator', status: 'Active' },
    { id: 'EMP-103', name: 'Bilal Ahmed', dept: 'Cutting', role: 'Operator', status: 'Active' },
    { id: 'EMP-104', name: 'Zainab Bibi', dept: 'Finishing', role: 'Operator', status: 'Active' },
    { id: 'EMP-105', name: 'Hamza Raza', dept: 'Packing', role: 'Operator', status: 'Active' },
    { id: 'EMP-106', name: 'Faisal Mehmood', dept: 'Quality Control', role: 'Inspector', status: 'Active' }
  ];

  const KEYS = {
    EMPLOYEES: 'trescon_qr_employees_v1',
    LOGS: 'trescon_qr_logs_v1',
    QUEUE: 'trescon_qr_offline_queue_v1',
    URL: 'trescon_qr_script_url_v1',
    DARK: 'trescon_qr_dark_v1',
    SHIFT: 'trescon_qr_shift_v1',
    ZOOM: 'trescon_qr_zoom_v1'
  };

  const $ = (id) => document.getElementById(id);

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function formatDisplayDate(iso) {
    const m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const p = (iso || todayISO()).split('-');
    return p.length === 3 ? `${p[2]}-${m[parseInt(p[1], 10) - 1]}-${p[0]}` : iso;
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
    const d = new Date(); d.setHours(h || 0, m || 0, 0, 0);
    return formatTime12(d);
  }
  function hhmmToMins(hhmm, fb) {
    const p = (hhmm || '').split(':').map(Number);
    return (p.length === 2 && !Number.isNaN(p[0]) && !Number.isNaN(p[1])) ? p[0] * 60 + p[1] : fb;
  }
  function normalizeId(raw) {
    const id = String(raw || '').trim().toUpperCase();
    return /^\d+$/.test(id) ? 'EMP-' + id.padStart(3, '0') : id;
  }
  function seedLogs() {
    const d = todayISO();
    return [
      { uid: 's1', empId: 'EMP-104', date: d, name: 'Zainab Bibi', dept: 'Finishing', action: 'Break', timestamp: '07:27 PM', time24: '19:27', exitReason: '-', lateIn: 'On Time', lateMins: 0 },
      { uid: 's2', empId: 'EMP-101', date: d, name: 'Usman Tariq', dept: 'Leather Dept', action: 'Clock Out', timestamp: '07:27 PM', time24: '19:27', exitReason: '-', lateIn: 'On Time', lateMins: 0 },
      { uid: 's3', empId: 'EMP-103', date: d, name: 'Bilal Ahmed', dept: 'Cutting', action: 'Clock In', timestamp: '09:12 AM', time24: '09:12', exitReason: '-', lateIn: 'LATE', lateMins: 12 }
    ];
  }

  let employees = JSON.parse(localStorage.getItem(KEYS.EMPLOYEES) || 'null') || DEFAULT_EMPLOYEES.slice();
  let logs = JSON.parse(localStorage.getItem(KEYS.LOGS) || 'null') || seedLogs();
  let offlineQueue = JSON.parse(localStorage.getItem(KEYS.QUEUE) || '[]');
  let scriptUrl = localStorage.getItem(KEYS.URL) || DEFAULT_SCRIPT_URL;
  let shiftTiming = JSON.parse(localStorage.getItem(KEYS.SHIFT) || 'null') || { start: '09:00', end: '18:00' };
  let uiZoom = parseFloat(localStorage.getItem(KEYS.ZOOM) || '1') || 1;

  let selectedAction = null;
  let selectedExitReason = 'Personal';
  let activeFilter = 'all';
  let lastRecordedUid = null;
  let html5QrScanner = null;
  let isScanning = false;
  let isSyncing = false;
  let lastScanLock = 0;
  let lastScannedKey = '';

  function saveState() {
    localStorage.setItem(KEYS.EMPLOYEES, JSON.stringify(employees));
    localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
    localStorage.setItem(KEYS.QUEUE, JSON.stringify(offlineQueue));
    localStorage.setItem(KEYS.URL, scriptUrl);
    localStorage.setItem(KEYS.SHIFT, JSON.stringify(shiftTiming));
    localStorage.setItem(KEYS.ZOOM, String(uiZoom));
  }

  function showToast(msg) {
    const t = $('toastMsg');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function triggerScreenButtonWave() {
    const targets = document.querySelectorAll('button, .icon-btn, .zoom-btn, .filter-pill, .kpi-card');
    targets.forEach((el, idx) => {
      el.classList.remove('btn-wave');
      void el.offsetWidth;
      el.style.animationDelay = `${Math.min(idx * 18, 220)}ms`;
      el.classList.add('btn-wave');
      setTimeout(() => {
        el.classList.remove('btn-wave');
        el.style.animationDelay = '';
      }, 900);
    });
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

  function applyTheme(dark, animate = false) {
    document.documentElement.classList.toggle('dark', dark);
    if (animate && $('darkModeBtn')) {
      const btn = $('darkModeBtn');
      btn.classList.remove('theme-anim');
      void btn.offsetWidth;
      btn.classList.add('theme-anim');
      setTimeout(() => btn.classList.remove('theme-anim'), 500);
    }
  }
  applyTheme(localStorage.getItem(KEYS.DARK) === '1', false);
  if ($('darkModeBtn')) {
    $('darkModeBtn').addEventListener('click', () => {
      const d = !document.documentElement.classList.contains('dark');
      localStorage.setItem(KEYS.DARK, d ? '1' : '0');
      applyTheme(d, true);
    });
  }

  function updateTimingUI() {
    const s12 = hhmmTo12(shiftTiming.start);
    const e12 = hhmmTo12(shiftTiming.end);
    if ($('headerTiming')) $('headerTiming').textContent = `• ${s12} - ${e12}`;
    if ($('desktopTimingText')) $('desktopTimingText').textContent = `${s12} to ${e12}`;
    if ($('shiftStartInput')) $('shiftStartInput').value = shiftTiming.start;
    if ($('shiftEndInput')) $('shiftEndInput').value = shiftTiming.end;
  }
  updateTimingUI();

  function updateNetUI() {
    const on = navigator.onLine;
    if ($('netDot')) $('netDot').classList.toggle('offline', !on);
    if ($('netText')) $('netText').textContent = on ? 'Online' : 'Offline';
    const c = offlineQueue.length;
    if ($('syncCount')) $('syncCount').textContent = c > 0 ? c : '';
    if ($('syncPill')) $('syncPill').classList.toggle('pending', c > 0);
  }
  window.addEventListener('online', () => { updateNetUI(); syncOfflineQueue(false); });
  window.addEventListener('offline', updateNetUI);
  updateNetUI();

  function getStatusMap(dateIso) {
    const map = {};
    employees.forEach(e => {
      map[e.id] = { emp: e, status: 'absent', lastAction: 'Not Arrived', lastTime: '--', isLate: false };
    });
    logs.filter(l => l.date === dateIso).slice().reverse().forEach(l => {
      if (!map[l.empId]) return;
      const m = map[l.empId];
      m.lastAction = l.action;
      m.lastTime = l.timestamp;
      if (['Clock In', 'Break Out', 'Gate In'].includes(l.action)) m.status = 'working';
      else if (['Break', 'Gate Out'].includes(l.action)) m.status = 'break';
      else if (l.action === 'Clock Out') m.status = 'out';
      if (l.action === 'Clock In' && l.lateIn === 'LATE') m.isLate = true;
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

  function renderAll() {
    const d = dateFilterEl ? (dateFilterEl.value || todayISO()) : todayISO();
    const label = formatDisplayDate(d);
    if ($('mobileDatePill')) $('mobileDatePill').textContent = label;
    if ($('desktopDatePill')) $('desktopDatePill').textContent = label;

    const list = Object.values(getStatusMap(d));
    const total = employees.length;
    const working = list.filter(x => x.status === 'working').length;
    const brk = list.filter(x => x.status === 'break').length;
    const out = list.filter(x => x.status === 'out').length;
    const absent = list.filter(x => x.status === 'absent').length;
    const late = list.filter(x => x.isLate).length;

    if ($('mTotal')) $('mTotal').textContent = total;
    if ($('mPresent')) $('mPresent').textContent = working + brk + out;
    if ($('mAbsent')) $('mAbsent').textContent = absent;

    if ($('dTotal')) $('dTotal').textContent = total;
    if ($('dSections')) $('dSections').textContent = `${new Set(employees.map(e => e.dept)).size} Departments`;
    if ($('dWorking')) $('dWorking').textContent = working;
    if ($('dBreak')) $('dBreak').textContent = brk;
    if ($('dOut')) $('dOut').textContent = out;
    if ($('dAbsent')) $('dAbsent').textContent = absent;
    if ($('dLate')) $('dLate').textContent = late;

    const dayLogs = logs.filter(l => l.date === d);
    if ($('punchCountPill')) $('punchCountPill').textContent = `${dayLogs.length} Punches`;

    if ($('feedList')) {
      const feedEl = $('feedList');
      feedEl.innerHTML = dayLogs.length === 0
        ? `<div style="text-align:center;color:var(--muted);padding:14px;font-size:12px;">No punches today</div>`
        : dayLogs.slice(0, 8).map(l => `
            <div class="feed-item">
              <div>
                <div class="feed-name">${l.name}</div>
                <div class="feed-sub">${l.empId} • ${l.dept}</div>
              </div>
              <div class="feed-right">
                <span class="badge ${badgeClass(l.action, l.exitReason)}">${l.action}</span>
                <div class="feed-time">${l.timestamp}</div>
              </div>
            </div>
          `).join('');
    }

    if ($('reportTableBody')) {
      const q = $('searchInput') ? $('searchInput').value.trim().toLowerCase() : '';
      if (activeFilter === 'absent') {
        const absentees = list.filter(x => x.status === 'absent' && (!q || x.emp.name.toLowerCase().includes(q) || x.emp.id.toLowerCase().includes(q) || x.emp.dept.toLowerCase().includes(q)));
        $('reportTableBody').innerHTML = absentees.length === 0
          ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No absent employees found</td></tr>`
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
          ? `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No records found</td></tr>`
          : rows.map(l => `<tr><td>${l.empId}</td><td>${formatDisplayDate(l.date)}</td><td>${l.name}</td><td>${l.dept}</td><td><span class="badge ${badgeClass(l.action, l.exitReason)}">${l.action}</span></td><td>${l.timestamp}</td><td>${l.exitReason}</td></tr>`).join('');
      }
    }
    updateNetUI();
  }

  function recordPunch(rawId) {
    const cleanId = normalizeId(rawId);
    const banner = $('lastScanBanner');
    if (!selectedAction) { showToast('Select an action first'); return; }
    const emp = employees.find(e => e.id.toUpperCase() === cleanId);
    if (!emp) {
      if (banner) banner.classList.add('error');
      if ($('lastScanText')) $('lastScanText').textContent = `Unknown ID: ${cleanId}`;
      return;
    }
    const now = new Date();
    const exitReason = selectedAction === 'Gate Out' ? selectedExitReason : '-';
    const minsNow = now.getHours() * 60 + now.getMinutes();
    const shiftStart = hhmmToMins(shiftTiming.start, 540);
    const isLate = selectedAction === 'Clock In' && minsNow > shiftStart;
    const rec = {
      uid: 'p-' + Date.now(), empId: emp.id, date: todayISO(), name: emp.name, dept: emp.dept,
      action: selectedAction, timestamp: formatTime12(now), time24: dateToHHMM(now),
      exitReason, lateIn: isLate ? 'LATE' : 'On Time', lateMins: isLate ? minsNow - shiftStart : 0
    };
    logs.unshift(rec);
    if (scriptUrl) offlineQueue.push(rec);
    lastRecordedUid = rec.uid;
    saveState();
    renderAll();

    if (banner) banner.classList.remove('error');
    if ($('lastScanText')) $('lastScanText').textContent = `${emp.name}: ${selectedAction}`;
    if ($('lastScanTime')) $('lastScanTime').textContent = rec.timestamp;
    if ($('adjustTimeInput')) $('adjustTimeInput').value = rec.time24;
    if ($('adjustBar')) $('adjustBar').classList.add('open');
    if ($('manualQrInput')) $('manualQrInput').value = '';
    if (navigator.onLine && scriptUrl) syncOfflineQueue(false);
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
      renderAll();
      if ($('lastScanTime')) $('lastScanTime').textContent = rec.timestamp;
      showToast(`Time updated: ${rec.timestamp}`);
    });
  }

  async function startCamera() {
    if ($('cameraActive')) $('cameraActive').style.display = 'block';
    if ($('camModeText')) $('camModeText').textContent = `Scanning: ${selectedAction || 'QR'}`;
    if (typeof Html5Qrcode === 'undefined') return;
    try {
      if (!html5QrScanner) html5QrScanner = new Html5Qrcode('qr-reader');
      if (isScanning) return;
      await html5QrScanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 170, height: 170 } }, (txt) => {
        const id = normalizeId(txt);
        const k = `${id}_${selectedAction || ''}`;
        if (k === lastScannedKey && (Date.now() - lastScanLock) < 60000) return;
        lastScannedKey = k;
        lastScanLock = Date.now();
        recordPunch(id);
      }, () => {});
      isScanning = true;
    } catch (e) {}
  }

  async function stopCamera() {
    if (html5QrScanner && isScanning) {
      try { await html5QrScanner.stop(); } catch (e) {}
      isScanning = false;
    }
    if ($('cameraActive')) $('cameraActive').style.display = 'none';
  }

  async function syncOfflineQueue(forceAnimate = true) {
    if (forceAnimate) triggerScreenButtonWave();
    const btn = $('syncPill');
    if (btn) btn.classList.add('spin');
    if (isSyncing || !scriptUrl || !navigator.onLine || offlineQueue.length === 0) {
      setTimeout(() => { if (btn) btn.classList.remove('spin'); }, 650);
      showToast(offlineQueue.length === 0 ? 'Cloud up to date' : 'Offline — queued');
      return;
    }
    isSyncing = true;
    const batch = offlineQueue.slice();
    try {
      await fetch(scriptUrl, {
        method: 'POST', mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'batchAttendance', records: batch })
      });
      const ids = new Set(batch.map(r => r.uid));
      offlineQueue = offlineQueue.filter(r => !ids.has(r.uid));
      saveState();
      renderAll();
      showToast('Cloud synced');
    } catch (e) {
      showToast('Sync failed');
    }
    isSyncing = false;
    if (btn) btn.classList.remove('spin');
    updateNetUI();
  }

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

  if ($('toggleCamBtn')) $('toggleCamBtn').addEventListener('click', () => isScanning ? stopCamera() : startCamera());
  if ($('stopCamBtn')) $('stopCamBtn').addEventListener('click', stopCamera);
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
  if ($('searchInput')) $('searchInput').addEventListener('input', renderAll);
  if (dateFilterEl) dateFilterEl.addEventListener('change', renderAll);

  document.querySelectorAll('.filter-pill').forEach(p => {
    p.addEventListener('click', () => {
      document.querySelectorAll('.filter-pill').forEach(x => x.classList.remove('active'));
      p.classList.add('active');
      activeFilter = p.dataset.filter;
      renderAll();
    });
  });

  document.querySelectorAll('[data-kpi]').forEach(card => {
    card.addEventListener('click', () => {
      const t = card.dataset.kpi;
      const d = dateFilterEl ? (dateFilterEl.value || todayISO()) : todayISO();
      const all = Object.values(getStatusMap(d));
      let items = all, title = 'Total Staff';
      if (t === 'working') { items = all.filter(x => x.status === 'working'); title = 'Working'; }
      else if (t === 'break') { items = all.filter(x => x.status === 'break'); title = 'On Break'; }
      else if (t === 'out') { items = all.filter(x => x.status === 'out'); title = 'Clocked Out'; }
      else if (t === 'absent') { items = all.filter(x => x.status === 'absent'); title = 'Absent'; }
      else if (t === 'late') { items = all.filter(x => x.isLate); title = 'Late In'; }
      if ($('kpiModalTitle')) $('kpiModalTitle').textContent = `${title} (${items.length})`;
      if ($('kpiModalBody')) {
        $('kpiModalBody').innerHTML = items.map(x => `<div class="m-row"><div><strong>${x.emp.name}</strong><div style="font-size:11px;color:var(--muted);">${x.emp.id} • ${x.emp.dept}</div></div><span class="badge ${x.status}">${x.lastAction}</span></div>`).join('');
      }
      if ($('kpiModal')) $('kpiModal').classList.add('open');
    });
  });

  function renderStaff() {
    if (!$('staffListContainer')) return;
    $('staffListContainer').innerHTML = employees.map(e => `<div class="m-row"><div><strong>${e.name}</strong> (${e.id})<div style="font-size:11px;color:var(--muted);">${e.dept}</div></div><span class="badge working">${e.status}</span></div>`).join('');
  }
  if ($('openStaffBtn')) $('openStaffBtn').addEventListener('click', () => { renderStaff(); $('staffModal').classList.add('open'); });
  if ($('addStaffForm')) {
    $('addStaffForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = normalizeId($('newEmpId').value);
      const name = $('newEmpName').value.trim();
      if (!id || !name || employees.some(x => x.id.toUpperCase() === id)) return;
      employees.push({
        id, name,
        dept: $('newEmpDept').value.trim(),
        role: $('newEmpRole').value.trim() || 'Operator',
        status: 'Active'
      });
      saveState();
      e.target.reset();
      renderStaff();
      renderAll();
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
      renderAll();
      $('settingsModal').classList.remove('open');
      showToast('Settings saved');
    });
  }
  if ($('manualSyncBtn')) $('manualSyncBtn').addEventListener('click', () => syncOfflineQueue(true));
  if ($('syncPill')) $('syncPill').addEventListener('click', () => syncOfflineQueue(true));
  if ($('resetDemoBtn')) {
    $('resetDemoBtn').addEventListener('click', () => {
      employees = DEFAULT_EMPLOYEES.slice();
      logs = seedLogs();
      offlineQueue = [];
      saveState();
      renderAll();
      showToast('Demo data reset');
    });
  }
  document.querySelectorAll('[data-close]').forEach(el => {
    el.addEventListener('click', () => {
      const m = $(el.dataset.close);
      if (m) m.classList.remove('open');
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
  if ($('printBtn')) $('printBtn').addEventListener('click', () => window.print());

  renderAll();
})();
