(() => {
  'use strict';

  const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwELLG1gopu3ZXIYP8itYye93ABj-kYTmqimbug9q9Ij3Q_REGaYHpegTvXLay6oZEKdg/exec';

  const KEYS = {
    EMPLOYEES: 'trescon_qr_employees_v1',
    DEPARTMENTS: 'trescon_qr_departments_v1',
    LOGS: 'trescon_qr_logs_v1',
    QUEUE: 'trescon_qr_offline_queue_v1',
    DELETED: 'trescon_qr_deleted_keys_v1',
    URL: 'trescon_qr_script_url_v1',
    DARK: 'trescon_qr_dark_v1',
    SHIFT: 'trescon_qr_shift_v1'
  };

  const ACTIONS = ['Clock In', 'Clock Out', 'Break', 'Break Out', 'Gate Out', 'Gate In'];

  const $ = (id) => document.getElementById(id);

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
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return todayISO();
  }

  function formatDisplayDate(iso) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const parts = (iso || todayISO()).split('-');
    return parts.length === 3 ? `${parts[2]}-${months[parseInt(parts[1], 10) - 1]}-${parts[0]}` : iso;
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

  function normalizeId(raw) {
    const id = String(raw || '').trim().toUpperCase();
    return /^\d+$/.test(id) ? 'EMP-' + id.padStart(3, '0') : id;
  }

  function makeEntryKey(empId, dateIso, action, timestamp) {
    return `${normalizeId(empId)}|${parseDateToISO(dateIso)}|${String(action || '').trim().toLowerCase()}|${normTime(timestamp)}`;
  }

  function isEmployeeActive(emp) {
    return String((emp && emp.status) || '').trim().toLowerCase() === 'active';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let employees = JSON.parse(localStorage.getItem(KEYS.EMPLOYEES) || '[]').filter(isEmployeeActive);
  let departments = JSON.parse(localStorage.getItem(KEYS.DEPARTMENTS) || '[]');
  let logs = JSON.parse(localStorage.getItem(KEYS.LOGS) || '[]');
  let offlineQueue = JSON.parse(localStorage.getItem(KEYS.QUEUE) || '[]');
  let deletedKeys = new Set(JSON.parse(localStorage.getItem(KEYS.DELETED) || '[]'));
  let scriptUrl = localStorage.getItem(KEYS.URL) || DEFAULT_SCRIPT_URL;
  let shiftTiming = JSON.parse(localStorage.getItem(KEYS.SHIFT) || 'null') || { start: '09:00', end: '18:00' };

  let selectedAction = 'Clock In';
  let currentEmp = null;
  let pendingExitReason = '-';
  let isScanning = false;
  let scanStream = null;
  let scanRaf = null;
  let barcodeDetector = null;
  let isPulling = false;
  let isSyncing = false;
  let lastScan = { id: '', action: '', at: 0 };

  function saveCache() {
    localStorage.setItem(KEYS.EMPLOYEES, JSON.stringify(employees));
    localStorage.setItem(KEYS.DEPARTMENTS, JSON.stringify(departments));
    localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
    localStorage.setItem(KEYS.QUEUE, JSON.stringify(offlineQueue));
    localStorage.setItem(KEYS.DELETED, JSON.stringify(Array.from(deletedKeys)));
    localStorage.setItem(KEYS.URL, scriptUrl);
    localStorage.setItem(KEYS.SHIFT, JSON.stringify(shiftTiming));
  }

  function showToast(msg) {
    const t = $('toastMsg') || $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function applyTheme(dark) {
    document.documentElement.classList.toggle('dark', dark);
  }

  function updateNetUI() {
    const online = navigator.onLine;
    if ($('netDot')) $('netDot').classList.toggle('offline', !online);
    if ($('netText')) $('netText').textContent = online ? 'Online' : 'Offline';
    const pending = offlineQueue.length;
    if ($('syncCount')) $('syncCount').textContent = pending > 0 ? pending : '';
    if ($('syncPill')) $('syncPill').classList.toggle('pending', pending > 0);
  }

  function computeLate(action, time24) {
    if (action !== 'Clock In') return { status: 'On Time', mins: 0 };
    const [sh, sm] = (shiftTiming.start || '09:00').split(':').map(Number);
    const [th, tm] = time24.split(':').map(Number);
    const diff = (th * 60 + tm) - (sh * 60 + sm);
    return diff > 10 ? { status: 'LATE', mins: diff } : { status: 'On Time', mins: 0 };
  }

  function getStatusMap(dateIso) {
    const map = {};
    employees.filter(isEmployeeActive).forEach(emp => {
      map[emp.id] = { emp, status: 'absent', lastAction: 'Not Arrived', lastTime: '--' };
    });
    logs.filter(l => l.date === dateIso).slice().reverse().forEach(log => {
      if (!map[log.empId]) return;
      const entry = map[log.empId];
      entry.lastAction = log.action;
      entry.lastTime = log.timestamp;
      if (['Clock In', 'Break Out', 'Gate In'].includes(log.action)) entry.status = 'working';
      else if (['Break', 'Gate Out'].includes(log.action)) entry.status = 'break';
      else if (log.action === 'Clock Out') entry.status = 'out';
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

  function setScanBanner(msg, type = 'info') {
    const el = $('scanStatusText') || $('scanBanner') || $('scanHint');
    if (!el) return;
    el.textContent = msg;
    el.dataset.state = type;
  }

  function syncActionButtons() {
    document.querySelectorAll('[data-action]').forEach(btn => {
      const act = btn.dataset.action;
      const isSelected = act === selectedAction;
      btn.classList.toggle('active', isSelected);
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });
    setScanBanner(`Tap any button above to scan (${selectedAction})`, 'info');
  }

  function getNextEmpId() {
    let maxNum = 0;
    employees.forEach(e => {
      const m = String(e.id || '').match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
    return 'EMP-' + String(maxNum + 1).padStart(3, '0');
  }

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
    sel.innerHTML = '<option value="">Select Department</option>';
    list.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      sel.appendChild(opt);
    });
    if (prev && list.includes(prev)) sel.value = prev;
  }

  function renderStaffModal() {
    populateDeptDropdown();
    const box = $('staffListContainer');
    if (!box) return;
    const active = employees.filter(isEmployeeActive);
    box.innerHTML = active.length === 0
      ? '<div class="empty-msg">No active employees</div>'
      : active.map(e => `
          <div class="m-row">
            <div>
              <div class="punch-name">${escapeHtml(e.id)} &bull; ${escapeHtml(e.name)}</div>
              <div class="punch-sub">${escapeHtml(e.dept)} &bull; ${escapeHtml(e.role || 'Operator')}</div>
            </div>
            <span class="badge working">Active</span>
          </div>
        `).join('');
  }

  function renderMobile() {
    const today = todayISO();
    const activeEmps = employees.filter(isEmployeeActive);
    const activeIdSet = new Set(activeEmps.map(e => e.id));
    const statusMap = getStatusMap(today);
    const statusList = Object.values(statusMap);

    const total = activeEmps.length;
    const present = statusList.filter(x => x.status !== 'absent').length;
    const absent = statusList.filter(x => x.status === 'absent').length;

    if ($('mTotal')) $('mTotal').textContent = total;
    if ($('mPresent')) $('mPresent').textContent = present;
    if ($('mAbsent')) $('mAbsent').textContent = absent;

    const todayLogs = logs.filter(l => l.date === today && activeIdSet.has(l.empId));
    if ($('todayCountPill')) $('todayCountPill').textContent = `Today: ${todayLogs.length}`;

    const listEl = $('dailyPunchesList') || $('feedList');
    if (listEl) {
      listEl.innerHTML = todayLogs.length === 0
        ? '<div class="empty-msg">No punches recorded today</div>'
        : todayLogs.map(l => `
            <div class="punch-row">
              <div>
                <div class="punch-name">${escapeHtml(l.name)}</div>
                <div class="punch-sub">${escapeHtml(l.empId)} &bull; ${escapeHtml(l.dept)}</div>
              </div>
              <div class="punch-right">
                <span class="badge ${badgeClass(l.action, l.exitReason)}">${escapeHtml(l.action)}</span>
                <div class="punch-time">${escapeHtml(l.timestamp)}</div>
              </div>
            </div>
          `).join('');
    }

    const qSelect = $('qrAttendanceSelect');
    if (qSelect) {
      const prev = qSelect.value;
      qSelect.innerHTML = '<option value="">No QR Attendance</option>';
      activeEmps.forEach(e => {
        const opt = document.createElement('option');
        opt.value = e.id;
        opt.textContent = `${e.id} — ${e.name} (${e.dept})`;
        qSelect.appendChild(opt);
      });
      if (prev && activeIdSet.has(prev)) qSelect.value = prev;
    }

    syncActionButtons();
    updateNetUI();
  }

  function recordAttendance(empId, action, exitReason = '-') {
    const cleanId = normalizeId(empId);
    const emp = employees.find(e => e.id === cleanId && isEmployeeActive(e));
    if (!emp) {
      showToast(`Employee not found: ${cleanId}`);
      setScanBanner(`Unknown QR / ID: ${cleanId}`, 'error');
      return;
    }

    const now = new Date();
    const dateIso = todayISO();
    const timestamp = formatTime12(now);
    const time24 = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const nowMs = Date.now();
    if (lastScan.id === emp.id && lastScan.action === action && nowMs - lastScan.at < 8000) {
      showToast(`Duplicate scan ignored: ${emp.name}`);
      return;
    }
    lastScan = { id: emp.id, action, at: nowMs };

    const lateInfo = computeLate(action, time24);
    const record = {
      uid: `m-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      stamp: nowMs,
      empId: emp.id,
      date: dateIso,
      name: emp.name,
      dept: emp.dept,
      action,
      timestamp,
      time24,
      exitReason: action === 'Gate Out' ? (exitReason || 'Personal') : '-',
      note: '',
      lateIn: lateInfo.status,
      lateMins: lateInfo.mins
    };

    logs.unshift(record);
    offlineQueue.push(record);
    saveCache();
    renderMobile();

    const msg = `${emp.name} — ${action} (${timestamp})`;
    showToast(msg);
    setScanBanner(msg, 'success');

    if (navigator.onLine && scriptUrl) {
      syncQueueNow(false);
    }
  }

  function stopScanner() {
    isScanning = false;
    if (scanRaf) {
      cancelAnimationFrame(scanRaf);
      scanRaf = null;
    }
    if (scanStream) {
      scanStream.getTracks().forEach(t => t.stop());
      scanStream = null;
    }
    const modal = $('scannerModal');
    if (modal) modal.classList.remove('open');
  }

  async function scanFrame(video) {
    if (!isScanning || !video) return;
    try {
      if (barcodeDetector && video.readyState >= 2) {
        const codes = await barcodeDetector.detect(video);
        if (codes && codes.length > 0) {
          const raw = String(codes[0].rawValue || '').trim();
          if (raw) {
            stopScanner();
            handleScannedValue(raw);
            return;
          }
        }
      }
    } catch (e) {
      // ignore transient frame errors
    }
    scanRaf = requestAnimationFrame(() => scanFrame(video));
  }

  function handleScannedValue(raw) {
    const id = normalizeId(raw);
    if (selectedAction === 'Gate Out') {
      currentEmp = employees.find(e => e.id === id) || { id, name: id, dept: 'General' };
      const reasonModal = $('gateReasonModal');
      if (reasonModal) {
        reasonModal.classList.add('open');
        return;
      }
    }
    recordAttendance(id, selectedAction, pendingExitReason);
  }

  async function openScannerForAction(action) {
    selectedAction = ACTIONS.includes(action) ? action : 'Clock In';
    syncActionButtons();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Camera unavailable — use dropdown or manual ID');
      return;
    }

    const modal = $('scannerModal');
    const video = $('qrVideo');
    if (!modal || !video) {
      showToast(`Selected: ${selectedAction}`);
      return;
    }

    try {
      stopScanner();
      if ('BarcodeDetector' in window) {
        barcodeDetector = new BarcodeDetector({ formats: ['qr_code', 'code_128'] });
      }
      scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      video.srcObject = scanStream;
      await video.play();
      isScanning = true;
      modal.classList.add('open');
      setScanBanner(`Scanning QR for ${selectedAction}...`, 'scanning');
      scanRaf = requestAnimationFrame(() => scanFrame(video));
    } catch (err) {
      stopScanner();
      showToast('Camera permission denied');
      setScanBanner('Camera blocked — select employee below', 'error');
    }
  }

  function normalizeSheetLogs(payload) {
    const rawRows = Array.isArray(payload)
      ? payload
      : (payload && (payload.records || payload.logs || payload.attendance || payload.rows)) || [];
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

  async function pullSheetData(showFeedback = false) {
    const btn = $('syncPill');
    if (btn) btn.classList.add('spin');
    if (!scriptUrl || !navigator.onLine || isPulling) {
      setTimeout(() => { if (btn) btn.classList.remove('spin'); }, 400);
      if (showFeedback) showToast(navigator.onLine ? 'No script URL' : 'Offline — cached data');
      return;
    }
    isPulling = true;
    try {
      const sep = scriptUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${scriptUrl}${sep}action=attendance&t=${Date.now()}`, { cache: 'no-store' });
      const data = JSON.parse(await res.text());

      if (Array.isArray(data.departments) && data.departments.length > 0) {
        departments = data.departments.map(d => String(d || '').trim()).filter(Boolean);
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
      saveCache();
      renderMobile();
      if (showFeedback) showToast('Sheet data updated');
    } catch (e) {
      if (showFeedback) showToast('Could not fetch sheet data');
    } finally {
      isPulling = false;
      if (btn) btn.classList.remove('spin');
      updateNetUI();
    }
  }

  async function syncQueueNow(showFeedback = true) {
    if (isSyncing || !scriptUrl || !navigator.onLine) {
      if (showFeedback) showToast(offlineQueue.length === 0 ? 'Queue is empty' : 'Offline — queued');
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
      saveCache();
      await pullSheetData(false);
      if (showFeedback) showToast('Queue synced');
    } catch (e) {
      if (showFeedback) showToast('Sync failed');
    } finally {
      isSyncing = false;
      updateNetUI();
    }
  }

  // Event bindings
  document.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action;
      if (btn.blur) btn.blur();
      openScannerForAction(act);
    });
  });

  if ($('qrAttendanceSelect')) {
    $('qrAttendanceSelect').addEventListener('change', (e) => {
      const val = e.target.value;
      if (!val) return;
      handleScannedValue(val);
      e.target.value = '';
    });
  }

  if ($('manualIdForm')) {
    $('manualIdForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('manualEmpInput');
      const val = input && input.value.trim();
      if (!val) return;
      stopScanner();
      handleScannedValue(val);
      input.value = '';
    });
  }

  document.querySelectorAll('[data-reason]').forEach(btn => {
    btn.addEventListener('click', () => {
      pendingExitReason = btn.dataset.reason || 'Personal';
      const id = currentEmp && currentEmp.id;
      currentEmp = null;
      const reasonModal = $('gateReasonModal');
      if (reasonModal) reasonModal.classList.remove('open');
      if (id) recordAttendance(id, 'Gate Out', pendingExitReason);
    });
  });

  if ($('stopScannerBtn')) $('stopScannerBtn').addEventListener('click', stopScanner);

  if ($('darkModeBtn')) {
    $('darkModeBtn').addEventListener('click', () => {
      const dark = !document.documentElement.classList.contains('dark');
      localStorage.setItem(KEYS.DARK, dark ? '1' : '0');
      applyTheme(dark);
    });
  }

  if ($('syncPill')) $('syncPill').addEventListener('click', () => syncQueueNow(true));

  if ($('openStaffBtn') && $('staffModal')) {
    $('openStaffBtn').addEventListener('click', () => {
      renderStaffModal();
      $('staffModal').classList.add('open');
    });
  }

  if ($('addStaffForm')) {
    $('addStaffForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = ($('newEmpName') && $('newEmpName').value.trim()) || '';
      const fatherName = ($('newEmpFather') && $('newEmpFather').value.trim()) || '';
      const dept = ($('newEmpDept') && $('newEmpDept').value.trim()) || '';
      const role = ($('newEmpRole') && $('newEmpRole').value.trim()) || 'Operator';
      const phone = ($('newEmpPhone') && $('newEmpPhone').value.trim()) || '';
      const cnic = ($('newEmpCnic') && $('newEmpCnic').value.trim()) || '';
      if (!name || !dept) return;
      const newEmp = { id: getNextEmpId(), name, fatherName, dept, role, phone, cnic, status: 'Active' };
      employees.push(newEmp);
      saveCache();
      e.target.reset();
      renderStaffModal();
      renderMobile();
      if (navigator.onLine && scriptUrl) {
        try {
          await fetch(scriptUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'addEmployee', employee: newEmp }) });
          showToast(`Added: ${newEmp.name}`);
        } catch (err) {
          showToast('Saved locally');
        }
      } else {
        showToast(`Added: ${newEmp.name}`);
      }
    });
  }

  if ($('openSettingsBtn') && $('settingsModal')) {
    $('openSettingsBtn').addEventListener('click', () => {
      if ($('shiftStartInput')) $('shiftStartInput').value = shiftTiming.start;
      if ($('shiftEndInput')) $('shiftEndInput').value = shiftTiming.end;
      if ($('scriptUrlInput')) $('scriptUrlInput').value = scriptUrl;
      $('settingsModal').classList.add('open');
    });
  }

  if ($('saveSettingsBtn')) {
    $('saveSettingsBtn').addEventListener('click', () => {
      shiftTiming = {
        start: ($('shiftStartInput') && $('shiftStartInput').value) || '09:00',
        end: ($('shiftEndInput') && $('shiftEndInput').value) || '18:00'
      };
      scriptUrl = ($('scriptUrlInput') && $('scriptUrlInput').value.trim()) || DEFAULT_SCRIPT_URL;
      saveCache();
      if ($('settingsModal')) $('settingsModal').classList.remove('open');
      showToast('Settings saved');
      pullSheetData(false);
    });
  }

  if ($('manualSyncBtn')) $('manualSyncBtn').addEventListener('click', () => syncQueueNow(true));

  if ($('resetDemoBtn')) {
    $('resetDemoBtn').addEventListener('click', () => {
      if (!confirm('Local cache clear karein?')) return;
      Object.values(KEYS).forEach(k => localStorage.removeItem(k));
      employees = [];
      departments = [];
      logs = [];
      offlineQueue = [];
      deletedKeys = new Set();
      scriptUrl = DEFAULT_SCRIPT_URL;
      shiftTiming = { start: '09:00', end: '18:00' };
      renderMobile();
      showToast('Cache cleared');
      pullSheetData(false);
    });
  }

  document.querySelectorAll('[data-close]').forEach(el => {
    el.addEventListener('click', () => {
      const targetId = el.dataset.close;
      if (targetId === 'scannerModal') stopScanner();
      else if (targetId && $(targetId)) $(targetId).classList.remove('open');
    });
  });

  window.addEventListener('online', () => { updateNetUI(); syncQueueNow(false); });
  window.addEventListener('offline', updateNetUI);

  applyTheme(localStorage.getItem(KEYS.DARK) === '1');
  updateNetUI();
  renderMobile();
  pullSheetData(false);
  setInterval(() => pullSheetData(false), 30000);
})();
