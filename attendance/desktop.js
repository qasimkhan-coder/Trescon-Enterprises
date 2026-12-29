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
    SHIFT: 'trescon_qr_shift_v1',
    ZOOM: 'trescon_qr_zoom_v1'
  };

  const KPI_COLORS = {
    total: '#3b82f6',
    working: '#16a34a',
    break: '#f59e0b',
    out: '#2563eb',
    absent: '#ef4444',
    late: '#f97316',
    gateout: '#e11d48'
  };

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

  let employees = JSON.parse(localStorage.getItem(KEYS.EMPLOYEES) || '[]').filter(isEmployeeActive);
  let departments = JSON.parse(localStorage.getItem(KEYS.DEPARTMENTS) || '[]');
  let logs = JSON.parse(localStorage.getItem(KEYS.LOGS) || '[]');
  let offlineQueue = JSON.parse(localStorage.getItem(KEYS.QUEUE) || '[]');
  let deletedKeys = new Set(JSON.parse(localStorage.getItem(KEYS.DELETED) || '[]'));
  let scriptUrl = localStorage.getItem(KEYS.URL) || DEFAULT_SCRIPT_URL;
  let shiftTiming = JSON.parse(localStorage.getItem(KEYS.SHIFT) || 'null') || { start: '09:00', end: '18:00' };
  let uiZoom = parseFloat(localStorage.getItem(KEYS.ZOOM) || '1') || 1;

  let activeFilter = 'all';
  let isPulling = false;
  let isSyncing = false;

  function saveCache() {
    localStorage.setItem(KEYS.EMPLOYEES, JSON.stringify(employees));
    localStorage.setItem(KEYS.DEPARTMENTS, JSON.stringify(departments));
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
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove('show'), 2000);
  }

  function updateClock() {
    if ($('desktopDatePill')) $('desktopDatePill').textContent = formatLiveDateTime();
  }

  function updateTimingUI() {
    if ($('desktopTimingText')) {
      $('desktopTimingText').textContent = `${hhmmTo12(shiftTiming.start)} to ${hhmmTo12(shiftTiming.end)}`;
    }
    if ($('shiftStartInput')) $('shiftStartInput').value = shiftTiming.start;
    if ($('shiftEndInput')) $('shiftEndInput').value = shiftTiming.end;
    if ($('scriptUrlInput')) $('scriptUrlInput').value = scriptUrl;
  }

  function applyZoom() {
    uiZoom = Math.min(1.25, Math.max(0.85, Number(uiZoom.toFixed(2))));
    document.documentElement.style.setProperty('--ui-scale', String(uiZoom));
    if ($('zoomValBtn')) $('zoomValBtn').textContent = `${Math.round(uiZoom * 100)}%`;
    saveCache();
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

  function badgeClass(action, reason) {
    if (['Clock In', 'Gate In', 'Break Out'].includes(action)) return 'working';
    if (action === 'Break') return 'break';
    if (action === 'Clock Out') return 'out';
    if (action === 'Gate Out') return reason === 'Factory Work' ? 'gate-f' : 'gate-p';
    return 'absent';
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

  function applyKpiCardColors() {
    document.querySelectorAll('.kpi-card[data-kpi]').forEach(card => {
      const k = card.dataset.kpi || '';
      const tone = KPI_COLORS[k] || '#3b82f6';
      card.style.setProperty('--kpi-tone', tone);
    });
  }

  function syncFilterUI() {
    document.querySelectorAll('.filter-pill').forEach(pill => {
      const f = pill.dataset.filter || 'all';
      const isActive = activeFilter === 'all' ? f === 'all' : f === activeFilter;
      pill.classList.toggle('active', isActive);
    });
    document.querySelectorAll('.kpi-card[data-kpi]').forEach(card => {
      const k = card.dataset.kpi || '';
      const isActive = (k === 'total' && activeFilter === 'staff') || k === activeFilter;
      const tone = KPI_COLORS[k] || '#3b82f6';
      card.classList.toggle('active-kpi', isActive);
      card.style.borderColor = isActive ? tone : '';
      card.style.outline = isActive ? `2px solid ${tone}` : '';
      card.style.outlineOffset = isActive ? '2px' : '';
    });
  }

  function toggleFilter(nextFilter, el) {
    if (el && typeof el.blur === 'function') el.blur();
    if (!nextFilter || nextFilter === 'all') {
      activeFilter = 'all';
    } else if (nextFilter === 'total') {
      activeFilter = activeFilter === 'staff' ? 'all' : 'staff';
    } else if (activeFilter === nextFilter) {
      activeFilter = 'all';
    } else {
      activeFilter = nextFilter;
    }
    renderDesktop();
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

  function renderStaffModal() {
    populateDeptDropdown();
    const box = $('staffListContainer');
    if (!box) return;
    const active = employees.filter(isEmployeeActive);
    box.innerHTML = active.length === 0
      ? '<div style="text-align:center;color:var(--muted);padding:12px;">No active employees</div>'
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
      if (showFeedback) showToast(navigator.onLine ? 'No script URL' : 'Offline — showing cached data');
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
      renderDesktop();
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

  function renderDesktop() {
    const dateInput = $('dateFilter');
    const selectedDate = (dateInput && dateInput.value) || todayISO();
    const q = ($('searchInput') && $('searchInput').value.trim().toLowerCase()) || '';

    const activeEmps = employees.filter(isEmployeeActive);
    const activeIdSet = new Set(activeEmps.map(e => e.id));
    const statusMap = getStatusMap(selectedDate);
    const statusList = Object.values(statusMap);

    const total = activeEmps.length;
    const working = statusList.filter(x => x.status === 'working').length;
    const onBreak = statusList.filter(x => x.status === 'break').length;
    const out = statusList.filter(x => x.status === 'out').length;
    const absent = statusList.filter(x => x.status === 'absent').length;
    const late = statusList.filter(x => x.isLate).length;

    if ($('dTotal')) $('dTotal').textContent = total;
    if ($('dSections')) $('dSections').textContent = `${new Set(activeEmps.map(e => e.dept)).size} Departments`;
    if ($('dWorking')) $('dWorking').textContent = working;
    if ($('dBreak')) $('dBreak').textContent = onBreak;
    if ($('dOut')) $('dOut').textContent = out;
    if ($('dAbsent')) $('dAbsent').textContent = absent;
    if ($('dLate')) $('dLate').textContent = late;

    const dayLogs = logs.filter(l => l.date === selectedDate && activeIdSet.has(l.empId));
    const dateLabel = formatDisplayDate(selectedDate);
    const countLabel = selectedDate === todayISO() ? 'Today' : dateLabel;
    if ($('punchCountPill')) $('punchCountPill').textContent = `${dayLogs.length} ${countLabel}`;

    const feedEl = $('feedList');
    if (feedEl) {
      feedEl.innerHTML = dayLogs.length === 0
        ? '<div style="text-align:center;color:var(--muted);padding:14px;font-size:12px;">No punches for selected date</div>'
        : dayLogs.map(l => `
            <div class="feed-item">
              <div>
                <div class="feed-name">${escapeHtml(l.name)}</div>
                <div class="feed-sub">${escapeHtml(l.empId)} &bull; ${escapeHtml(l.dept)}</div>
              </div>
              <div class="feed-right">
                <span class="badge ${badgeClass(l.action, l.exitReason)}">${escapeHtml(l.action)}</span>
                <div class="feed-time">${escapeHtml(l.timestamp)}</div>
              </div>
            </div>
          `).join('');
    }

    const tbody = $('reportTableBody');
    if (tbody) {
      if (activeFilter === 'staff') {
        const staffRows = activeEmps.filter(e =>
          !q || e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q) || e.dept.toLowerCase().includes(q)
        );
        tbody.innerHTML = staffRows.length === 0
          ? '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No staff found</td></tr>'
          : staffRows.map(e => {
              const st = statusMap[e.id];
              const label = st ? st.lastAction : 'Not Arrived';
              const cls = st ? st.status : 'absent';
              const tm = st ? st.lastTime : '--';
              return `<tr>
                <td>${escapeHtml(e.id)}</td>
                <td>${escapeHtml(dateLabel)}</td>
                <td>${escapeHtml(e.name)}</td>
                <td>${escapeHtml(e.dept)}</td>
                <td><span class="badge ${cls}">${escapeHtml(label)}</span></td>
                <td>${escapeHtml(tm)}</td>
                <td>${escapeHtml(e.role || '-')}</td>
              </tr>`;
            }).join('');
      } else if (activeFilter === 'absent') {
        const absentees = statusList.filter(x =>
          x.status === 'absent' &&
          (!q || x.emp.name.toLowerCase().includes(q) || x.emp.id.toLowerCase().includes(q) || x.emp.dept.toLowerCase().includes(q))
        );
        tbody.innerHTML = absentees.length === 0
          ? '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No absent employees found</td></tr>'
          : absentees.map(x => `
              <tr>
                <td>${escapeHtml(x.emp.id)}</td>
                <td>${escapeHtml(dateLabel)}</td>
                <td>${escapeHtml(x.emp.name)}</td>
                <td>${escapeHtml(x.emp.dept)}</td>
                <td><span class="badge absent">Absent</span></td>
                <td>--</td>
                <td>-</td>
              </tr>
            `).join('');
      } else {
        let rows = dayLogs;
        if (activeFilter === 'working') rows = rows.filter(l => ['Clock In', 'Break Out', 'Gate In'].includes(l.action));
        else if (activeFilter === 'break') rows = rows.filter(l => l.action === 'Break');
        else if (activeFilter === 'out') rows = rows.filter(l => l.action === 'Clock Out');
        else if (activeFilter === 'late') rows = rows.filter(l => l.lateIn === 'LATE');
        else if (activeFilter === 'gateout') rows = rows.filter(l => l.action === 'Gate Out');

        if (q) {
          rows = rows.filter(l =>
            l.name.toLowerCase().includes(q) ||
            l.empId.toLowerCase().includes(q) ||
            l.dept.toLowerCase().includes(q) ||
            l.action.toLowerCase().includes(q)
          );
        }

        tbody.innerHTML = rows.length === 0
          ? '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No records found</td></tr>'
          : rows.map(l => `
              <tr>
                <td>${escapeHtml(l.empId)}</td>
                <td>${escapeHtml(formatDisplayDate(l.date))}</td>
                <td>${escapeHtml(l.name)}</td>
                <td>${escapeHtml(l.dept)}</td>
                <td><span class="badge ${badgeClass(l.action, l.exitReason)}">${escapeHtml(l.action)}</span></td>
                <td>${escapeHtml(l.timestamp)}</td>
                <td>${escapeHtml(l.exitReason)}</td>
              </tr>
            `).join('');
      }
    }

    syncFilterUI();
    updateNetUI();
  }

  document.querySelectorAll('.kpi-card[data-kpi]').forEach(card => {
    card.addEventListener('click', () => toggleFilter(card.dataset.kpi || 'all', card));
  });
  document.querySelectorAll('.filter-pill').forEach(pill => {
    pill.addEventListener('click', () => toggleFilter(pill.dataset.filter || 'all', pill));
  });

  if ($('searchInput')) $('searchInput').addEventListener('input', renderDesktop);
  if ($('dateFilter')) {
    if (!$('dateFilter').value) $('dateFilter').value = todayISO();
    $('dateFilter').addEventListener('change', renderDesktop);
  }

  if ($('zoomInBtn')) $('zoomInBtn').addEventListener('click', () => { uiZoom += 0.05; applyZoom(); });
  if ($('zoomOutBtn')) $('zoomOutBtn').addEventListener('click', () => { uiZoom -= 0.05; applyZoom(); });
  if ($('zoomValBtn')) $('zoomValBtn').addEventListener('click', () => { uiZoom = 1; applyZoom(); });

  if ($('darkModeBtn')) {
    $('darkModeBtn').addEventListener('click', () => {
      const dark = !document.documentElement.classList.contains('dark');
      localStorage.setItem(KEYS.DARK, dark ? '1' : '0');
      applyTheme(dark);
    });
  }

  if ($('syncPill')) $('syncPill').addEventListener('click', () => pullSheetData(true));
  if ($('manualSyncBtn')) $('manualSyncBtn').addEventListener('click', () => syncQueueNow(true));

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
      renderDesktop();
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
      updateTimingUI();
      $('settingsModal').classList.add('open');
    });
  }

  if ($('saveSettingsBtn')) {
    $('saveSettingsBtn').addEventListener('click', () => {
      shiftTiming = {
        start: ($('shiftStartInput') && $('shiftStartInput').value) || '09:00',
        end: ($('shiftEndInput') && $('shiftEndInput').value) || '18:00'
      };
      const nextUrl = ($('scriptUrlInput') && $('scriptUrlInput').value.trim()) || DEFAULT_SCRIPT_URL;
      scriptUrl = nextUrl;
      saveCache();
      updateTimingUI();
      if ($('settingsModal')) $('settingsModal').classList.remove('open');
      showToast('Settings saved');
      pullSheetData(false);
    });
  }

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
      uiZoom = 1;
      applyKpiCardColors();
      applyZoom();
      updateTimingUI();
      renderDesktop();
      showToast('Cache cleared');
      pullSheetData(false);
    });
  }

  document.querySelectorAll('[data-close]').forEach(el => {
    el.addEventListener('click', () => {
      const targetId = el.dataset.close;
      if (targetId && $(targetId)) $(targetId).classList.remove('open');
    });
  });

  window.addEventListener('online', () => { updateNetUI(); pullSheetData(false); });
  window.addEventListener('offline', updateNetUI);

  applyKpiCardColors();
  applyTheme(localStorage.getItem(KEYS.DARK) === '1');
  applyZoom();
  updateTimingUI();
  updateNetUI();
  updateClock();
  renderDesktop();
  setInterval(updateClock, 1000);
  pullSheetData(false);
  setInterval(() => pullSheetData(false), 30000);
})();
