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

  const $ = (id) => document.getElementById(id);

  // Built-in Web Audio API Beep (no external mp3 needed)
  let audioCtx = null;
  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (_) {}
  }

  function playSuccessBeep() {
    try {
      unlockAudio();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;

      // Clean dual-tone chime (880Hz -> 1320Hz)
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch (_) {}
  }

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

  function hhmmTo12(hhmm) {
    const [h, m] = (hhmm || '09:00').split(':').map(Number);
    const d = new Date();
    d.setHours(h || 0, m || 0, 0, 0);
    return formatTime12(d);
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

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/);
    return ((parts[0] && parts[0][0]) || '') + ((parts[1] && parts[1][0]) || '');
  }

  let employees = JSON.parse(localStorage.getItem(KEYS.EMPLOYEES) || '[]').filter(isEmployeeActive);
  let departments = JSON.parse(localStorage.getItem(KEYS.DEPARTMENTS) || '[]');
  let logs = JSON.parse(localStorage.getItem(KEYS.LOGS) || '[]');
  let offlineQueue = JSON.parse(localStorage.getItem(KEYS.QUEUE) || '[]');
  let deletedKeys = new Set(JSON.parse(localStorage.getItem(KEYS.DELETED) || '[]'));
  let scriptUrl = localStorage.getItem(KEYS.URL) || DEFAULT_SCRIPT_URL;
  let shiftTiming = JSON.parse(localStorage.getItem(KEYS.SHIFT) || 'null') || { start: '09:00', end: '18:00' };

  let selectedAction = 'Clock In';
  let exitReason = 'Personal';
  let selectedBulkIds = new Set();
  let html5Qr = null;
  let isScanning = false;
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
    const t = $('toast');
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

  function setBanner(msg, isError = false, timeText = '') {
    if ($('banner')) $('banner').classList.toggle('error', isError);
    if ($('bannerText')) $('bannerText').textContent = msg;
    if ($('bannerTime')) $('bannerTime').textContent = timeText;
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

  function toneColor(action, reason) {
    if (['Clock In', 'Gate In', 'Break Out'].includes(action)) return '#16a34a';
    if (action === 'Break') return '#f59e0b';
    if (action === 'Clock Out') return '#2563eb';
    if (action === 'Gate Out') return reason === 'Factory Work' ? '#0d9488' : '#e11d48';
    return '#64748b';
  }

  function syncActionUI() {
    document.querySelectorAll('#actions .act-card').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.action === selectedAction);
    });
    if ($('reasonBox')) {
      $('reasonBox').classList.toggle('open', selectedAction === 'Gate Out');
    }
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

  function updateBulkCount() {
    if ($('bulkCount')) $('bulkCount').textContent = `${selectedBulkIds.size} selected`;
  }

  function renderBulkList() {
    const listEl = $('bulkList');
    if (!listEl) return;
    const q = (($('bulkSearch') && $('bulkSearch').value) || '').trim().toLowerCase();
    const active = employees.filter(isEmployeeActive).filter(e =>
      !q || e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q) || e.dept.toLowerCase().includes(q)
    );
    if (active.length === 0) {
      listEl.innerHTML = '<div class="feed-sub" style="text-align:center;padding:10px;">No active staff found</div>';
      updateBulkCount();
      return;
    }
    listEl.innerHTML = active.map(e => {
      const checked = selectedBulkIds.has(e.id) ? 'checked' : '';
      return `
        <label class="bulk-item">
          <div class="staff-meta">
            <span class="staff-id">${escapeHtml(e.id)}</span>
            <span class="staff-name">${escapeHtml(e.name)}</span>
            <span class="staff-role">${escapeHtml(e.dept)}</span>
          </div>
          <input type="checkbox" data-emp-id="${escapeHtml(e.id)}" ${checked} />
        </label>
      `;
    }).join('');
    listEl.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.empId;
        if (cb.checked) selectedBulkIds.add(id);
        else selectedBulkIds.delete(id);
        updateBulkCount();
      });
    });
    updateBulkCount();
  }

  function renderMobile() {
    const today = todayISO();
    if ($('mobileDatePill')) $('mobileDatePill').textContent = formatDisplayDate(today);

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
    if ($('countPill')) $('countPill').textContent = `Today: ${todayLogs.length}`;

    const feedEl = $('feedList');
    if (feedEl) {
      feedEl.innerHTML = todayLogs.length === 0
        ? '<div class="feed-sub" style="text-align:center;padding:16px;">No punches recorded today</div>'
        : todayLogs.map(l => {
            const tone = toneColor(l.action, l.exitReason);
            return `
              <div class="feed-item" style="--tone:${tone};">
                <div class="feed-avatar">${escapeHtml(initials(l.name).toUpperCase() || 'QR')}</div>
                <div class="feed-main">
                  <div class="feed-name">${escapeHtml(l.name)}</div>
                  <div class="feed-sub">${escapeHtml(l.empId)} &bull; ${escapeHtml(l.dept)}${l.note ? ' &bull; ' + escapeHtml(l.note) : ''}</div>
                </div>
                <div class="feed-meta">
                  <span class="badge ${badgeClass(l.action, l.exitReason)}">${escapeHtml(l.action)}</span>
                  <span class="feed-time">${escapeHtml(l.timestamp)}</span>
                </div>
                <button type="button" class="del-btn" data-uid="${escapeHtml(l.uid)}" title="Delete">&times;</button>
              </div>
            `;
          }).join('');

      feedEl.querySelectorAll('.del-btn').forEach(btn => {
        btn.addEventListener('click', () => deletePunch(btn.dataset.uid));
      });
    }

    renderBulkList();
    syncActionUI();
    updateNetUI();
  }

  function recordAttendance(empId, action, opts = {}) {
    const cleanId = normalizeId(empId);
    const emp = employees.find(e => e.id === cleanId && isEmployeeActive(e));
    if (!emp) {
      showToast(`Employee not found: ${cleanId}`);
      setBanner(`Unknown QR / ID: ${cleanId}`, true);
      return;
    }

    const now = new Date();
    const dateIso = todayISO();
    const time24 = opts.time24 || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const timestamp = opts.time24 ? hhmmTo12(opts.time24) : formatTime12(now);

    const nowMs = Date.now();
    if (!opts.skipDupCheck && lastScan.id === emp.id && lastScan.action === action && nowMs - lastScan.at < 7000) {
      showToast(`Duplicate scan ignored: ${emp.name}`);
      return;
    }
    lastScan = { id: emp.id, action, at: nowMs };

    const lateInfo = computeLate(action, time24);
    const reason = action === 'Gate Out' ? (opts.exitReason || exitReason || 'Personal') : '-';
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
      exitReason: reason,
      note: opts.note || '',
      lateIn: lateInfo.status,
      lateMins: lateInfo.mins
    };

    logs.unshift(record);
    offlineQueue.push(record);
    saveCache();
    renderMobile();

    // Play beautiful chime on success
    playSuccessBeep();

    setBanner(`${emp.name} — ${action}`, false, timestamp);
    showToast(`${emp.name}: ${action}`);

    if (navigator.onLine && scriptUrl) {
      syncQueueNow(false);
    }
  }

  async function deletePunch(uid) {
    const idx = logs.findIndex(l => l.uid === uid);
    if (idx === -1) return;
    const target = logs[idx];
    logs.splice(idx, 1);
    offlineQueue = offlineQueue.filter(q => q.uid !== uid);
    deletedKeys.add(makeEntryKey(target.empId, target.date, target.action, target.timestamp));
    offlineQueue.push({
      type: 'deleteAttendance',
      uid: `del-${Date.now()}`,
      record: {
        empId: target.empId,
        date: target.date,
        action: target.action,
        timestamp: target.timestamp
      }
    });
    saveCache();
    renderMobile();
    showToast('Punch removed');
    if (navigator.onLine && scriptUrl) {
      syncQueueNow(false);
    }
  }

  async function stopScanner() {
    isScanning = false;
    if (html5Qr) {
      try {
        if (html5Qr.isScanning) await html5Qr.stop();
        html5Qr.clear();
      } catch (e) {
        // ignore cleanup error
      }
      html5Qr = null;
    }
    if ($('cameraBox')) $('cameraBox').classList.remove('open');
  }

  async function startScanner(action) {
    unlockAudio();
    const targetAction = action || selectedAction;

    // 1-tap toggle: if scanner is already ON for this same button, turn it OFF
    if (isScanning && selectedAction === targetAction) {
      await stopScanner();
      setBanner('Scanner stopped — tap any button to scan', false);
      showToast('Scanner OFF');
      return;
    }

    selectedAction = targetAction;
    syncActionUI();

    if (typeof Html5Qrcode === 'undefined') {
      showToast('Scanner library not loaded');
      setBanner('Camera scanner unavailable — use No QR Attendance', true);
      return;
    }

    await stopScanner();
    if ($('cameraBox')) $('cameraBox').classList.add('open');
    if ($('camText')) $('camText').textContent = `Scanning: ${selectedAction}`;

    try {
      html5Qr = new Html5Qrcode('qr-reader');
      isScanning = true;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 210, height: 210 } },
        async (decodedText) => {
          if (!isScanning) return;
          const raw = String(decodedText || '').trim();
          await stopScanner();
          if (raw) recordAttendance(raw, selectedAction, { exitReason });
        },
        () => {}
      );
    } catch (err) {
      await stopScanner();
      showToast('Camera permission denied');
      setBanner('Camera blocked — use No QR Attendance', true);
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

  function openKpiModal(type) {
    const modal = $('modal');
    const title = $('modalTitle');
    const form = $('staffForm');
    const list = $('modalList');
    if (!modal || !title || !list) return;
    if (form) form.style.display = 'none';

    const statusMap = getStatusMap(todayISO());
    const all = Object.values(statusMap);
    let rows = all;
    if (type === 'present') {
      title.textContent = 'Present Staff';
      rows = all.filter(x => x.status !== 'absent');
    } else if (type === 'absent') {
      title.textContent = 'Absent Staff';
      rows = all.filter(x => x.status === 'absent');
    } else {
      title.textContent = 'Total Active Staff';
    }

    list.innerHTML = rows.length === 0
      ? '<div class="feed-sub" style="text-align:center;padding:12px;">No records</div>'
      : rows.map(x => `
          <div class="m-row">
            <div>
              <div class="feed-name">${escapeHtml(x.emp.id)} &bull; ${escapeHtml(x.emp.name)}</div>
              <div class="feed-sub">${escapeHtml(x.emp.dept)} &bull; ${escapeHtml(x.lastTime)}</div>
            </div>
            <span class="badge ${x.status}">${escapeHtml(x.lastAction)}</span>
          </div>
        `).join('');
    modal.classList.add('open');
  }

  // Action buttons (1-tap ON, 1-tap OFF on same button)
  document.querySelectorAll('#actions .act-card').forEach(btn => {
    btn.addEventListener('click', () => startScanner(btn.dataset.action));
  });

  // Gate Out reasons
  document.querySelectorAll('#reasonBox .reason-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      exitReason = btn.dataset.reason || 'Personal';
      document.querySelectorAll('#reasonBox .reason-btn').forEach(b => {
        b.classList.remove('active-personal', 'active-factory');
      });
      btn.classList.add(exitReason === 'Factory Work' ? 'active-factory' : 'active-personal');
    });
  });

  if ($('stopBtn')) $('stopBtn').addEventListener('click', stopScanner);

  // No QR collapsible
  if ($('noQrToggle') && $('noQrBody')) {
    $('noQrToggle').addEventListener('click', () => {
      const open = !$('noQrBody').classList.contains('open');
      $('noQrBody').classList.toggle('open', open);
      $('noQrToggle').setAttribute('aria-expanded', String(open));
      if ($('noQrArrow')) $('noQrArrow').innerHTML = open ? '&#9652;' : '&#9662;';
      if (open) renderBulkList();
    });
  }

  if ($('bulkSearch')) $('bulkSearch').addEventListener('input', renderBulkList);
  if ($('bulkClearBtn')) {
    $('bulkClearBtn').addEventListener('click', () => {
      selectedBulkIds.clear();
      if ($('bulkSearch')) $('bulkSearch').value = '';
      renderBulkList();
    });
  }

  if ($('bulkSubmitBtn')) {
    $('bulkSubmitBtn').addEventListener('click', () => {
      if (selectedBulkIds.size === 0) {
        showToast('Select at least one employee');
        return;
      }
      unlockAudio();
      const time24 = ($('bulkTime') && $('bulkTime').value) || '';
      const note = (($('bulkNote') && $('bulkNote').value) || '').trim() || 'No QR';
      selectedBulkIds.forEach(id => {
        recordAttendance(id, selectedAction, { time24, note, exitReason, skipDupCheck: true });
      });
      selectedBulkIds.clear();
      if ($('bulkNote')) $('bulkNote').value = '';
      renderBulkList();
    });
  }

  // KPI modals
  document.querySelectorAll('.mini-kpi[data-kpi]').forEach(btn => {
    btn.addEventListener('click', () => openKpiModal(btn.dataset.kpi));
  });

  // Staff modal
  if ($('staffBtn') && $('modal')) {
    $('staffBtn').addEventListener('click', () => {
      populateDeptDropdown();
      if ($('modalTitle')) $('modalTitle').textContent = 'Master Staff (Active Only)';
      if ($('staffForm')) $('staffForm').style.display = 'flex';
      const active = employees.filter(isEmployeeActive);
      if ($('modalList')) {
        $('modalList').innerHTML = active.length === 0
          ? '<div class="feed-sub" style="text-align:center;padding:10px;">No active employees</div>'
          : active.map(e => `
              <div class="m-row">
                <div>
                  <div class="feed-name">${escapeHtml(e.id)} &bull; ${escapeHtml(e.name)}</div>
                  <div class="feed-sub">${escapeHtml(e.dept)} &bull; ${escapeHtml(e.role || 'Operator')}</div>
                </div>
                <span class="badge working">Active</span>
              </div>
            `).join('');
      }
      $('modal').classList.add('open');
    });
  }

  if ($('staffForm')) {
    $('staffForm').addEventListener('submit', async (e) => {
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
      renderMobile();
      if ($('staffBtn')) $('staffBtn').click();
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

  if ($('syncPill')) $('syncPill').addEventListener('click', () => pullSheetData(true));

  if ($('themeBtn')) {
    $('themeBtn').addEventListener('click', () => {
      const dark = !document.documentElement.classList.contains('dark');
      localStorage.setItem(KEYS.DARK, dark ? '1' : '0');
      applyTheme(dark);
    });
  }

  document.querySelectorAll('#modal [data-close]').forEach(el => {
    el.addEventListener('click', () => {
      if ($('modal')) $('modal').classList.remove('open');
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
