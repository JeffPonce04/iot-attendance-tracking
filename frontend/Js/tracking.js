(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const state = {
        academic: { academicYears: [], yearLevels: [], sections: [], subjects: [], teachers: [] },
        devices: [],
        activeSession: null,
        summary: null,
        pollTimer: null,
        toastTimer: null,
        scanMessageTimer: null,
          activeFilter: 'all',
        seenSessionId: null,
        seenScans: new Set(),
        feedKeys: new Set(),
        tapQueue: [],
        tapTimer: null,
        lastSig: null,
        polling: false,
        pollCount: 0
    };

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));

    function setOptions(select, rows, label, value = 'id', placeholder = '— Select —') {
        if (!select) return;
        const current = select.value;
        select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + rows.map(row => `<option value="${row[value]}">${escapeHtml(label(row))}</option>`).join('');
        if (rows.some(row => String(row[value]) === String(current))) select.value = current;
    }

    function setPageLoading(on) {
        const layout = document.querySelector('.tracker-layout');
        const body = $('attendanceTableBody');
        if (!layout) return;
        if (on) {
            if (layout.classList.contains('is-loading')) return;
            layout.classList.add('is-loading');
            body.innerHTML = Array.from({ length: 6 }).map(() =>
                `<tr class="sk-row"><td><span class="sk-avatar sk-shimmer"></span></td>` +
                `<td><span class="sk-bar sk-shimmer" style="width:70%"></span><span class="sk-bar sk-shimmer" style="width:40%;margin-top:8px"></span></td>` +
                `<td><span class="sk-bar sk-shimmer" style="width:60px"></span></td>` +
                `<td><span class="sk-bar sk-shimmer" style="width:70px"></span></td></tr>`
            ).join('');
            // Hard cap: never show the skeleton longer than 5 seconds.
            state.loadTimer = setTimeout(() => setPageLoading(false), 5000);
        } else {
            clearTimeout(state.loadTimer);
             layout.classList.remove('is-loading');
            layout.classList.add('reveal');
            setTimeout(() => layout.classList.remove('reveal'), 1200);
            if (body.querySelector('.sk-row')) {
                body.innerHTML = '<tr class="empty-row"><td colspan="4"><i class="fa-solid fa-inbox"></i> No records yet.<br>Activate the scanner to begin.</td></tr>';
            }
        }
    }

    function setPageLoadingOld(on, text) {
        const loader = $('pageLoader');
        if (!loader) return;
        if (text && $('pageLoaderText')) $('pageLoaderText').textContent = text;
        if (on) {
            loader.hidden = false;
            loader.classList.remove('done');
        } else {
            loader.classList.add('done');
            setTimeout(() => { loader.hidden = true; }, 300);
        }
    }

    // Styled replacement for window.confirm. Returns a Promise<boolean>.
    function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', tone = 'danger', icon = 'fa-triangle-exclamation' } = {}) {
        return new Promise(resolve => {
            const modal = $('confirmModal'), backdrop = $('confirmBackdrop');
            const okBtn = $('confirmOkBtn'), cancelBtn = $('confirmCancelBtn');
            if (!modal) { resolve(window.confirm(message)); return; }
            if (modal.classList.contains('show')) { resolve(false); return; }

            $('confirmTitle').textContent = title;
            $('confirmMessage').textContent = message;
            $('confirmOkLabel').textContent = confirmText;
            cancelBtn.textContent = cancelText;
            $('confirmIcon').className = `fa-solid ${icon}`;
            modal.dataset.tone = tone;

            const finish = result => {
                modal.classList.remove('show');
                backdrop.classList.remove('show');
                okBtn.removeEventListener('click', onOk);
                cancelBtn.removeEventListener('click', onCancel);
                backdrop.removeEventListener('click', onCancel);
                document.removeEventListener('keydown', onKey, true);
                resolve(result);
            };
            const onOk = () => finish(true);
            const onCancel = () => finish(false);
            const onKey = event => {
                if (event.key === 'Escape') { event.stopPropagation(); finish(false); }
            };

            okBtn.addEventListener('click', onOk);
            cancelBtn.addEventListener('click', onCancel);
            backdrop.addEventListener('click', onCancel);
            document.addEventListener('keydown', onKey, true);

            modal.classList.add('show');
            backdrop.classList.add('show');
            okBtn.focus();
        });
    }

    function showToast(message, type = 'success') {        const toast = $('saveToast');
        if (!toast) { window.alert(message); return; }
        toast.textContent = message;
        toast.className = `save-toast show ${type}`;
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
    }

    function showScanResult(message, type = 'success') {
        const box = $('scan-result');
        if (!box) return;
        box.textContent = message;
        box.classList.remove('success', 'warning');
        box.classList.add('show', type);
        clearTimeout(state.scanMessageTimer);
        state.scanMessageTimer = setTimeout(() => box.classList.remove('show', 'success', 'warning'), 5000);
    }

      function showErrorModal(title, message, retryFn, registerFn) {
        const modal = $('errorModal');
        if (!modal) { showScanResult(message, 'warning'); return; }
        // Polling can fail every 2.5 s, so do not stack or rewrite an open modal.
        if (modal.classList.contains('show')) return;
        $('errorTitle').textContent = title;
        $('errorMessage').textContent = message || 'Please try again.';
        state.errorRetry = retryFn || null;
              state.errorRegister = registerFn || null;
        $('errorRegisterBtn').hidden = !registerFn;
        $('errorCloseBtn').textContent = registerFn ? 'Cancel' : 'Close';
        $('errorRetryBtn').style.display = retryFn && !registerFn ? '' : 'none';
        modal.classList.add('show');
        $('errorBackdrop').classList.add('show');
    }

    function hideErrorModal() {
        $('errorModal')?.classList.remove('show');
        $('errorBackdrop')?.classList.remove('show');
    }

    async function clearDeviceError(deviceId) {
        try {
            await window.apiRequest(`/devices/${deviceId}/clear-error`, { method: 'POST' });
            state.dismissedErrorAt = null;
            showToast('Error cleared. The scanner is ready again.');
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    async function checkDeviceError(deviceId) {
        try {
            const res = await window.apiRequest(`/devices/${deviceId}/error`);
            console.log('[device error check]', res);
            showDeviceError({ id: deviceId, pending_error: res.pending_error, pending_error_at: res.pending_error_at });
        } catch (error) {
            console.warn('[device error check failed]', error.message);
        }
    }

    // Shows the ESP32's pending error. It keeps showing on every poll until Try Again,
    // unless the user closed this same error.
        // Pulls the card UID out of an "unregistered card" message. Returns null for other errors.
    // Adjust the word list if your server uses different wording.
    function unregisteredUid(message) {
        const text = String(message || '');
        if (/HTTP \d{3}/.test(text)) return null;
        if (!/unregistered|not registered|unknown|no student|not found|no active card|no card/i.test(text)) return null;
        const match = text.match(/\b([0-9A-F]{8,20})\b/i);
        return match ? match[1].toUpperCase() : null;
    }

    async function registerUnknownCard(deviceId, uid) {
        try { await window.apiRequest(`/devices/${deviceId}/clear-error`, { method: 'POST' }); } catch (_) {}
        location.href = `students.html?register_rfid=${encodeURIComponent(uid)}`;
    }

    function showDeviceError(device) {
        if (!device?.pending_error) return;
        if (state.dismissedErrorAt && state.dismissedErrorAt === device.pending_error_at) return;
        if ($('errorModal')?.classList.contains('show')) return;
        state.shownErrorAt = device.pending_error_at;
              state.errorDeviceId = device.id;
        const uid = unregisteredUid(device.pending_error);
        if (uid) {
            showErrorModal('Unregistered RFID card', `Card ${uid} is not registered to any student. Register it now?`, null, () => registerUnknownCard(device.id, uid));
        } else {
            showErrorModal('RFID scan error', device.pending_error, () => clearDeviceError(device.id));
        }
    }

    function localDateString() {        const date = new Date();
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function formatTime(value) {
        if (!value) return '—';
        const [hours, minutes] = String(value).slice(0, 5).split(':').map(Number);
        if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value;
        const suffix = hours >= 12 ? 'PM' : 'AM';
        return `${String(hours % 12 || 12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
    }

    function dateKey(value) {
        // Returns YYYY-MM-DD in Philippine time
        return value ? new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) : '';
    }

    function formatDate(value) {
        return value ? new Date(value).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }) : '';
    }

    function formatDateTime(value) {        if (!value) return '—';
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
    }

    function setSetupDisabled(disabled) {
        ['academicYearSelect', 'yearSelect', 'sectionSelect', 'subjectSelect', 'teacherSelect', 'deviceSelect', 'dateInput', 'timeStartInput', 'timeEndInput', 'attendanceTypeSelect', 'gracePeriodInput'].forEach(id => {
            if ($(id)) $(id).disabled = disabled;
        });
    }

    function setScannerUi(active) {
        const button = $('activateBtn');
        button.innerHTML = active
            ? '<i class="fa-solid fa-circle-stop"></i> Deactivate Scanner'
            : '<i class="fa-solid fa-qrcode"></i> Activate Scanner';
        button.classList.toggle('active-state', active);
        $('scannerStatusBadge').classList.toggle('active', active);
        $('scannerStatusText').textContent = active ? 'Scanner Active – Ready to Scan' : 'Scanner Inactive';
        $('scannerIconWrapper').classList.toggle('active', active);
        $('scannerTitle').textContent = active ? 'Scanner Active' : 'Scanner Ready';
        setSetupDisabled(active);
        $('doneBtn').classList.toggle('show', !active && Boolean(state.activeSession || state.summary));
    }

    function refreshSections() {
        const yearLevelId = $('yearSelect').value;
        const academicYearId = $('academicYearSelect').value;
        const rows = state.academic.sections.filter(section => section.status === 'ACTIVE' &&
            String(section.year_level_id) === String(yearLevelId) && String(section.academic_year_id) === String(academicYearId));
        setOptions($('sectionSelect'), rows, row => row.name, 'id', '— Select Section —');
        refreshSubjects();
    }

    function refreshSubjects() {
        const sectionId = $('sectionSelect').value;
        const rows = state.academic.subjects.filter(subject => subject.status === 'ACTIVE' && String(subject.section_id) === String(sectionId));
        setOptions($('subjectSelect'), rows, row => `${row.code} — ${row.name}`, 'id', '— Select Subject —');
        $('subjectSelect').disabled = rows.length === 0;
        const selected = rows.find(row => String(row.id) === $('subjectSelect').value) || rows[0];
        if (selected) {
            $('subjectSelect').value = selected.id;
            $('teacherSelect').value = selected.teacher_id || '';
        } else $('teacherSelect').value = '';
    }

    async function loadReferences() {
        const [academic, deviceResult] = await Promise.all([
            window.apiRequest('/academic-data'),
            window.apiRequest('/devices')
        ]);
        state.academic = academic;
        state.devices = deviceResult.devices || [];

        setOptions($('academicYearSelect'), (academic.academicYears || []).filter(row => row.status === 'ACTIVE'), row => row.name);
        setOptions($('yearSelect'), (academic.yearLevels || []).filter(row => row.status === 'ACTIVE'), row => row.name);
        setOptions($('teacherSelect'), (academic.teachers || []).filter(row => row.status === 'ACTIVE'), row => row.full_name, 'id', '— Optional —');
        setOptions($('deviceSelect'), state.devices.filter(row => row.is_enabled), row => `${row.name} (${row.device_code})`);

        const currentYear = academic.academicYears.find(row => row.is_current && row.status === 'ACTIVE') || academic.academicYears.find(row => row.status === 'ACTIVE');
        if (currentYear) $('academicYearSelect').value = currentYear.id;
        const firstLevel = (academic.yearLevels || []).find(row => row.status === 'ACTIVE');
        if (firstLevel) $('yearSelect').value = firstLevel.id;
        refreshSections();
        $('dateInput').value = localDateString();
        $('timeStartInput').value = '';
        $('timeEndInput').value = '';
        $('gracePeriodInput').value = '15';
    }

    function avatar(row) {
        return row.photo_url
            ? `<img class="tap-photo" src="${escapeHtml(row.photo_url)}" alt="">`
            : `<span class="tap-photo">${escapeHtml(String(row.full_name || '?').charAt(0))}</span>`;
    }

    function playTapQueue() {
        if (state.tapTimer || !state.tapQueue.length) return;
        const row = state.tapQueue.shift();
        const status = String(row.status || '');
        const time = new Date(row.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const label = state.activeSession?.attendance_type === 'TIME_OUT' ? 'Time Out' : 'Time In';

        // Every tap replaces the highlighted card.
        const card = $('tapCard');
        card.innerHTML = `${avatar(row)}<div><h3>${escapeHtml(row.full_name)}</h3><p><i class="fa-regular fa-clock"></i> ${label}: <b>${escapeHtml(time)}</b></p><span class="tap-status ${escapeHtml(status.toLowerCase())}">${escapeHtml(status)}</span></div>`;
        card.hidden = false;
        card.style.animation = 'none';
        void card.offsetWidth;          // restart the pop animation for each tap
        card.style.animation = '';
        state.tapTimer = setTimeout(() => { state.tapTimer = null; playTapQueue(); }, 1500);
    }

    function showNewScans(rows, sessionId) {
        const key = row => `${row.student_id}|${row.scanned_at}`;
          let fresh = [];
        if (state.seenSessionId !== sessionId) {
            clearTimeout(state.tapTimer);
            state.tapTimer = null;
            state.tapQueue = [];
            state.seenSessionId = sessionId;
                state.seenScans = new Set();
            state.feedKeys = new Set();
            $('tapCard').hidden = true;
            fresh = rows.slice(0, 1);
            rows.forEach(row => state.seenScans.add(key(row)));
        } else {
            fresh = rows.filter(row => !state.seenScans.has(key(row))).reverse();
            fresh.forEach(row => state.seenScans.add(key(row)));
        }
        state.tapQueue.push(...fresh);
        playTapQueue();
    }

function notAttendedRows() {
        return (state.summary?.students || [])
                       .filter(row => !row.scanned_at)
            .sort((a, b) => (a.status === 'EXCUSED') - (b.status === 'EXCUSED') || String(a.full_name).localeCompare(String(b.full_name)));
    }

    function renderNotAttended() {
        const rows = notAttendedRows();
        $('notAttCount').textContent = rows.filter(row => row.status !== 'EXCUSED').length;
        $('notAttTitle').textContent = sessionClosed(state.summary) ? 'Absent Students' : 'Not Yet Attended';        $('notAttBody').innerHTML = rows.length
            ? rows.map((row, i) => {
                const excused = row.status === 'EXCUSED';
                const statusCell = excused
                    ? `<span class="na-badge excused">Excused</span><span class="na-reason">${escapeHtml(row.excuse_reason || '')}</span>`
                    : '<span class="na-badge absent">Absent</span>';
                const actionCell = excused
                    ? `<button type="button" class="na-act" data-undo="${escapeHtml(row.id)}">Undo</button>`
                    : `<button type="button" class="na-act primary" data-excuse="${escapeHtml(row.id)}">Excuse</button>`;
                return `<tr><td>${i + 1}</td><td>${escapeHtml(row.full_name)}<br><span class="student-id">${escapeHtml(row.student_id)}</span></td><td>${statusCell}</td><td>${actionCell}</td></tr>`;
            }).join('')
            : '<tr><td colspan="4" class="na-empty">Everyone has attended.</td></tr>';
    }

    function openNotAttended() {
        renderNotAttended();
        $('notAttModal').classList.add('show');
        $('notAttBackdrop').classList.add('show');
    }

    function closeNotAttended() {
        $('notAttModal')?.classList.remove('show');
        $('notAttBackdrop')?.classList.remove('show');
    }

    function sessionClosed(summary) {
        return (summary?.session?.status || state.activeSession?.status) === 'CLOSED';
    }

    function patchStudent(studentId, changes) {
        const row = (state.summary?.students || []).find(item => String(item.id) === String(studentId));
        if (!row) return;
        Object.assign(row, changes);
        renderSummary(state.summary, true);
    }

    function setCount(id, value) {        const el = $(id);
        if (!el) return;
        cancelAnimationFrame(el._raf);
        const from = parseInt(el.textContent, 10);
        if (typeof value !== 'number' || Number.isNaN(from) || from === value) {
            el.textContent = value;
            return;
        }
        const start = performance.now(), dur = 400;
        const step = now => {
            const t = Math.min((now - start) / dur, 1);
            el.textContent = Math.round(from + (value - from) * (1 - Math.pow(1 - t, 3)));
            if (t < 1) el._raf = requestAnimationFrame(step);
        };
        el._raf = requestAnimationFrame(step);
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
    }

    function renderInsights(summary) {
        const students = summary?.students || [];
        const closed = sessionClosed(summary);
        const unscanned = students.filter(row => !row.scanned_at && row.status !== 'EXCUSED').length;
               setCount('insTotal', students.length);
            setCount('insAttended', students.filter(row => row.scanned_at).length);
        // Live count while the scanner runs; becomes 0 once the session is closed.
        setCount('insNotYet', closed ? 0 : unscanned);        // Late and Absent are only recorded after the scanner is deactivated.
              setCount('insLate', closed ? students.filter(row => row.status === 'LATE').length : '—');
               setCount('insNot', closed ? unscanned : '—');
               setCount('insExcused', students.filter(row => row.status === 'EXCUSED').length);
        // keep the list live while it is open (the page polls every 2.5 s)
        if ($('notAttModal')?.classList.contains('show')) renderNotAttended();
    }

function openExcuse(studentId) {
        const row = (state.summary?.students || []).find(item => String(item.id) === String(studentId));
        if (!row) return;
        state.excuseStudentId = row.id;
        $('excuseName').textContent = `${row.full_name} (${row.student_id})`;
        $('excuseReason').value = '';
        $('excuseError').textContent = '';
        $('excuseModal').classList.add('show');
        $('excuseBackdrop').classList.add('show');
        $('excuseReason').focus();
    }

    function closeExcuse() {
        $('excuseModal')?.classList.remove('show');
        $('excuseBackdrop')?.classList.remove('show');
    }

    async function reloadSummary() {
        if (!state.activeSession?.id) return;
        const result = await window.apiRequest(`/attendance-sessions/${state.activeSession.id}/summary`);
        renderSummary(result.summary);
    }

    async function saveExcuse() {
        const reason = $('excuseReason').value.trim();
        if (!reason) {
            $('excuseError').textContent = 'Please enter a reason.';
            return;
        }
        if (!state.activeSession?.id) return;
        $('excuseSaveBtn').disabled = true;
        patchStudent(state.excuseStudentId, { status: 'EXCUSED', excuse_reason: reason });
        closeExcuse();        try {
            await window.apiRequest(`/attendance-sessions/${state.activeSession.id}/excuse`, {
                method: 'POST',
                body: { student_id: state.excuseStudentId, reason }
            });
            closeExcuse();
            await reloadSummary();
            showToast('Student marked as excused.');
        } catch (error) {
              showToast(error.message, 'error');
            reloadSummary().catch(() => {});
        } finally {
            $('excuseSaveBtn').disabled = false;
        }
    }

    async function undoExcuse(studentId) {
        if (!state.activeSession?.id) return;
        try {
            await window.apiRequest(`/attendance-sessions/${state.activeSession.id}/unexcuse`, {
                method: 'POST',
                body: { student_id: Number(studentId) }
            });
            await reloadSummary();
            showToast('Excuse removed.');
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    async function removeScan(studentId) {
        if (state.activeSession?.status !== 'ACTIVE') return;
        const row = (state.summary?.students || []).find(item => String(item.id) === String(studentId));
        const name = row?.full_name || 'this student';
        if (!await confirmDialog({
            title: 'Remove Scan?',
            message: `Remove ${name}'s scan? They will need to tap their RFID card again.`,
            confirmText: 'Remove Scan',
            icon: 'fa-rotate-left'
        })) return;
        patchStudent(studentId, { status: 'PENDING', scanned_at: null });
                try {
            await window.apiRequest(`/attendance-sessions/${state.activeSession.id}/remove-scan`, {
                method: 'POST',
                body: { student_id: Number(studentId) }
            });
reloadSummary().catch(() => {});
            showToast(`${name}'s scan was removed. They can scan again.`);
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    function renderLiveFeed(summary) {     const rows = (summary?.students || []).filter(row => row.scanned_at).sort((a, b) => new Date(b.scanned_at) - new Date(a.scanned_at));
        $('recordCount').textContent = `${rows.length} Scan${rows.length === 1 ? '' : 's'}`;
        showNewScans(rows, summary?.session?.id);        if (!rows.length) {
            $('attendanceTableBody').innerHTML = '<tr class="empty-row"><td colspan="4"><i class="fa-solid fa-inbox"></i> No accepted RFID scans have been recorded for this session.</td></tr>';
            return;
        }
             let animIdx = 0;
        $('attendanceTableBody').innerHTML = rows.map(row => {
            const fk = `${row.id}|${row.scanned_at}`;
            const isNew = !state.feedKeys.has(fk);
            state.feedKeys.add(fk);
            const delay = isNew ? (animIdx++) * 60 : 0;
            const status = row.status || 'PENDING';
            const badge = status === 'PRESENT' || status === 'RECORDED' ? 'present' : status === 'LATE' ? 'late' : 'absent';
            const time = new Date(row.scanned_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const removeBtn = state.activeSession?.status === 'ACTIVE'
    ? `<button type="button" class="feed-remove" data-remove="${escapeHtml(row.id)}" title="Remove this scan so the student can scan again"><i class="fa-solid fa-rotate-left"></i> Remove</button>`
    : '';
return `<tr class="${isNew ? 'row-new' : ''}" style="--d:${delay}ms"><td>${avatar(row)}</td><td class="student-name">

${escapeHtml(row.full_name)}<br><span class="student-id">${escapeHtml(row.student_id)}</span></td><td>${escapeHtml(time)}</td><td class="status-cell"><span class="status-badge ${badge}">${escapeHtml(status)}</span>${removeBtn}</td></tr>`;       }).join('');
        if (animIdx > 0) {
            const first = $('attendanceTableBody').querySelector('tr');
            first?.classList.add('row-highlight');
            setTimeout(() => first?.classList.remove('row-highlight'), 1200);
        }
    }

    function renderSummary(summary, force) {
        const sig = JSON.stringify([summary.session?.status, summary.present, summary.late, summary.absent, summary.excused, summary.latest_scan?.scanned_at, summary.students]);
        if (!force && sig === state.lastSig) return;
        state.lastSig = sig;
        state.summary = summary;
        const isTimeOut = (summary.attendance_type || state.activeSession?.attendance_type) === 'TIME_OUT';
        const present = Number(summary.present || 0);
        const late = Number(summary.late || 0);
        const absent = Number(summary.absent || 0);
        const total = Number(summary.total || 0);
        const rate = Number(summary.attendance_percentage || 0);

        $('sumPresent').textContent = present;
        $('sumLate').textContent = late;
        $('sumAbsent').textContent = absent;
        $('sumRate').textContent = `${rate.toFixed(1)}%`;
        $('cntAll').textContent = total;
        $('cntPresent').textContent = present;
        $('cntLate').textContent = late;
        $('cntAbsent').textContent = absent;
        renderInsights(summary);        $('summaryNote').hidden = !(!summary.students?.some(row => row.scanned_at) && summary.session?.status === 'CLOSED');
        $('summaryMeta').textContent = `${summary.session?.subject?.name || ''} · ${summary.session?.section?.name || ''} · ${formatDate(summary.session?.session_date)} · ${(summary.attendance_type || '').replace('_', ' ')}`;
        const presentLabel = document.querySelector('#summaryCard .sum-tile.present span');
        if (presentLabel) presentLabel.textContent = isTimeOut ? 'Time Out Recorded' : 'Present';
        const timeHeader = document.querySelector('#summaryCard thead th:nth-child(4)');
        const feedTimeHeader = $('feedTimeHeader');
        if (feedTimeHeader) feedTimeHeader.textContent = isTimeOut ? 'Time Out' : 'Time In';
        if (timeHeader) timeHeader.textContent = isTimeOut ? 'Time Out' : 'Time In';

        const denom = total || 1;
        $('segPresent').style.width = `${(present / denom) * 100}%`;
        $('segLate').style.width = `${(late / denom) * 100}%`;
        $('segAbsent').style.width = `${(absent / denom) * 100}%`;
            renderSummaryTable();
        renderLiveFeed(summary);
    }

    function renderSummaryTable() {
        if (!state.summary) return;
        const filterStatus = String(state.activeFilter || 'all').toUpperCase();
        const rows = [...(state.summary.students || [])].filter(row => state.activeFilter === 'all' || row.status === filterStatus || (filterStatus === 'PRESENT' && row.status === 'RECORDED'));
        const priority = { ABSENT: 0, PENDING: 1, EXCUSED: 2, LATE: 3, PRESENT: 4, RECORDED: 4 };
                rows.sort((a, b) => (priority[a.status] ?? 4) - (priority[b.status] ?? 4) || String(a.full_name).localeCompare(String(b.full_name)));
        if (!rows.length) {
            $('summaryTableBody').innerHTML = '<tr class="empty-row"><td colspan="5">No students in this category.</td></tr>';
            return;
        }
        const isTimeOut = (state.summary.attendance_type || state.activeSession?.attendance_type) === 'TIME_OUT';
        $('summaryTableBody').innerHTML = rows.map((row, index) => {
            const status = row.status || 'PENDING';
            const label = status === 'RECORDED' ? 'Recorded' : status.charAt(0) + status.slice(1).toLowerCase();
            const icon = status === 'PRESENT' || status === 'RECORDED' ? 'fa-circle-check' : status === 'LATE' ? 'fa-clock' : status === 'ABSENT' ? 'fa-circle-xmark' : status === 'EXCUSED' ? 'fa-file-circle-check' : 'fa-hourglass-half';
            const time = row.scanned_at ? new Date(row.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
            return `<tr class="summary-row row-${status.toLowerCase()}" style="--i:${index}"><td>${index + 1}</td><td><span class="student-id">${escapeHtml(row.student_id)}</span></td><td>${escapeHtml(row.full_name)}</td><td>${escapeHtml(time)}</td><td><span class="status-badge ${status === 'PRESENT' || status === 'RECORDED' ? 'present' : status === 'LATE' ? 'late' : status === 'ABSENT' ? 'absent' : 'pending'}"><i class="fa-solid ${icon}"></i> ${escapeHtml(label)}</span></td></tr>`;
        }).join('');
    }

    async function refreshLiveData() {
        if (state.polling || document.hidden || !state.activeSession) return;
        state.polling = true;
        try { await refreshLiveDataOnce(); } finally { state.polling = false; }
    }

    async function refreshLiveDataOnce() {
        if (!state.activeSession) return;
        try {
            const slow = state.pollCount++ % 3 === 0;
            const [summaryResult, devicesResult] = await Promise.all([
                window.apiRequest(`/attendance-sessions/${state.activeSession.id}/summary`),
                slow ? window.apiRequest('/devices') : Promise.resolve(null)
            ]);
            const summary = summaryResult.summary;
            renderSummary(summary);
            const latest = summary.latest_scan;
            $('scan-result').textContent = latest
                ? `Latest accepted scan: ${latest.student?.full_name || 'Student'} — ${latest.status} at ${formatDateTime(latest.scanned_at)}`
                : 'Waiting for a physical RFID card scan from the ESP32.';
            $('scan-result').classList.add('show');
            if (!devicesResult) return;
            const device = (devicesResult.devices || []).find(row => Number(row.id) === Number(state.activeSession.device_id));            const connection = device?.is_online ? `ESP32 ONLINE · last seen ${formatDateTime(device.last_seen_at)}` : `ESP32 OFFLINE · last seen ${formatDateTime(device?.last_seen_at)}`;
            const online = Boolean(device?.is_online);
            const lastSeen = device?.last_seen_at ? new Date(device.last_seen_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'never';
            $('scannerInstruction').textContent = `${state.activeSession.subject?.name || ''} · ${state.activeSession.section?.name || ''}\n${online ? 'ESP32 online' : `ESP32 last seen: ${lastSeen}`}`;
            $('scannerStatusBadge').classList.toggle('offline', !online);
            $('scannerStatusText').textContent = online ? 'Scanner Active – Ready to Scan' : 'Scanner Offline – Check ESP32';
           checkDeviceError(state.activeSession.device_id);             } catch (error) {
            showScanResult(`Unable to refresh attendance data: ${error.message}`, 'warning');
            showErrorModal('Connection problem', `Unable to refresh attendance data: ${error.message}`, refreshLiveData);        }
    }

    function startPolling() {
        clearInterval(state.pollTimer);
        state.pollTimer = setInterval(refreshLiveData, 2500);
    }

    function stopPolling() {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
    }

    function openSummary() {
        if (!state.summary) return;
        $('summaryCard').classList.add('show');
        $('modalBackdrop').classList.add('show');
        document.body.classList.add('modal-open');
        $('summaryCard').scrollTop = 0;
        $('saveBtn').disabled = false;
        $('saveBtn').classList.remove('saved');
        $('saveBtn').innerHTML = '<i class="fa-solid fa-file-excel"></i> Export Excel';
        renderSummaryTable();
    }

    function hideSummary() {
        $('summaryCard').classList.remove('show');
        $('modalBackdrop').classList.remove('show');
        document.body.classList.remove('modal-open');
    }

    async function closeActiveSession() {
        if (!state.activeSession) return;
        const result = await window.apiRequest(`/attendance-sessions/${state.activeSession.id}/close`, { method: 'POST' });
        stopPolling();
        renderSummary(result.summary);
        state.activeSession = result.summary.session || state.activeSession;
        setScannerUi(false);
        $('scannerInstruction').textContent = 'Session closed. Attendance records and absences are saved in MySQL.';
        showScanResult('Scanner deactivated. The session was closed and unscanned eligible students were recorded as absent.', 'success');
        $('doneBtn').classList.add('show');
        showToast('Attendance session closed and saved to the database.');
    }

    window.toggleScanner = async function () {
        if (state.activeSession?.status === 'ACTIVE') {
            const ok = await confirmDialog({
                title: 'Deactivate scanner?',
                message: 'This will close the attendance session. Unscanned eligible students will be marked absent.',
                confirmText: 'Deactivate',
                icon: 'fa-circle-stop'
            });
            if (!ok) return;
            
            try { await closeActiveSession(); }
            catch (error) { showScanResult(error.message, 'warning'); }
            return;
        }

        const payload = {
            academic_year_id: Number($('academicYearSelect').value),
            year_level_id: Number($('yearSelect').value),
            section_id: Number($('sectionSelect').value),
            subject_id: Number($('subjectSelect').value),
            teacher_id: $('teacherSelect').value ? Number($('teacherSelect').value) : null,
            device_id: Number($('deviceSelect').value),
            session_date: $('dateInput').value,
            start_time: $('timeStartInput').value,
            end_time: $('timeEndInput').value,
            attendance_type: $('attendanceTypeSelect').value,
            grace_period_minutes: Number($('gracePeriodInput').value)
        };

        if (!payload.academic_year_id || !payload.year_level_id || !payload.section_id || !payload.subject_id || !payload.device_id || !payload.session_date || !payload.start_time || !payload.end_time) {
            showScanResult('Please complete the academic year, year level, section, subject, device, date and time fields.', 'warning');
            return;
        }
        if (payload.start_time >= payload.end_time) {
            showScanResult('End Time must be later than Start Time.', 'warning');
            return;
        }
        if (payload.session_date !== localDateString()) {
            showScanResult('The ESP32 accepts scans only for a session scheduled for today. Select today\'s date.', 'warning');
            return;
        }

             $('activateBtn').disabled = true;
        $('activateBtn').innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Activating…';
        try {
            const created = await window.apiRequest('/attendance-sessions', { method: 'POST', body: payload });
            const activated = await window.apiRequest(`/attendance-sessions/${created.session.id}/activate`, { method: 'POST' });
            state.activeSession = activated.session;
            state.summary = null;
            setScannerUi(true);
            $('scannerInstruction').textContent = `${state.activeSession.subject?.name || ''} (${state.activeSession.section?.name || ''}) · ${formatTime(payload.start_time)} - ${formatTime(payload.end_time)} · Waiting for ESP32 heartbeat.`;
            $('doneBtn').classList.remove('show');
            hideSummary();
            showScanResult('Attendance session activated. The ESP32 will receive the active session on its next poll.', 'success');
            await refreshLiveData();
            startPolling();
        } catch (error) {
            showScanResult(error.message, 'warning');
            showErrorModal('Could not activate scanner', error.message, () => window.toggleScanner());
        } finally {
            $('activateBtn').disabled = false;
            if (state.activeSession?.status !== 'ACTIVE') setScannerUi(false);
        }
    };

       async function loadExistingActiveSession(prefetched) {
           const result = prefetched ? await prefetched : await window.apiRequest('/attendance-sessions?status=ACTIVE');
        const session = (result.data || [])[0];
        if (!session) return;
        state.activeSession = session;
        $('academicYearSelect').value = session.academic_year_id;
        $('yearSelect').value = session.year_level_id;
        refreshSections();
        $('sectionSelect').value = session.section_id;
        refreshSubjects();
        $('subjectSelect').value = session.subject_id;
        $('teacherSelect').value = session.teacher_id || '';
        $('deviceSelect').value = session.device_id;
        $('dateInput').value = dateKey(session.session_date);
                $('timeStartInput').value = String(session.start_time).slice(0, 5);
        $('timeEndInput').value = String(session.end_time).slice(0, 5);
        $('attendanceTypeSelect').value = session.attendance_type;
        $('gracePeriodInput').value = session.grace_period_minutes;
        setScannerUi(true);
        await refreshLiveData();
        startPolling();
    }

    document.addEventListener('DOMContentLoaded', async () => {
        $('toggleSetupBtn')?.addEventListener('click', () => {
            const hidden = $('setupFormBody').classList.toggle('hidden');
            $('toggleSetupBtn').innerHTML = hidden ? '<i class="fa-solid fa-chevron-down"></i>' : '<i class="fa-solid fa-chevron-up"></i>';
            $('toggleSetupBtn').title = hidden ? 'Show Settings' : 'Hide Settings';
        });
        $('academicYearSelect')?.addEventListener('change', refreshSections);
        $('yearSelect')?.addEventListener('change', refreshSections);
        $('sectionSelect')?.addEventListener('change', refreshSubjects);
        $('subjectSelect')?.addEventListener('change', () => {
            const subject = state.academic.subjects.find(row => String(row.id) === $('subjectSelect').value);
            $('teacherSelect').value = subject?.teacher_id || '';
        });
        $('doneBtn')?.addEventListener('click', async () => {
            if (state.activeSession?.status === 'ACTIVE') {
                const ok = await confirmDialog({
                    title: 'Close this session?',
                    message: 'Absent records will be generated for eligible students who have not scanned.',
                    confirmText: 'Close Session',
                    tone: 'primary',
                    icon: 'fa-flag-checkered'
                });
                if (!ok) return;                try { await closeActiveSession(); }
                catch (error) { showToast(error.message, 'error'); return; }
            }
            if (state.activeSession?.id && !state.summary) {
                try {
                    const result = await window.apiRequest(`/attendance-sessions/${state.activeSession.id}/summary`);
                    renderSummary(result.summary);
                } catch (error) { showToast(error.message, 'error'); return; }
            }
            openSummary();
        });
        $('saveBtn')?.addEventListener('click', async () => {
            if (!state.activeSession?.id) return;
            try {
                await window.apiDownload(`/reports/attendance.xlsx?session_id=${state.activeSession.id}`, `attendance-session-${state.activeSession.id}.xlsx`);
            } catch (error) { showToast(error.message, 'error'); }
        });
        $('newSessionBtn')?.addEventListener('click', async () => {
            hideSummary();
            state.activeSession = null;
            state.summary = null;
            clearTimeout(state.tapTimer);
            state.tapTimer = null;
            state.tapQueue = [];
            state.seenSessionId = null;
            state.lastSig = null;
            state.pollCount = 0;
            $('tapCard').hidden = true;
          ['insTotal', 'insAttended', 'insNotYet', 'insLate', 'insNot', 'insExcused'].forEach(id => { $(id).textContent = '0'; });
            closeNotAttended();
            setScannerUi(false);
            $('doneBtn').classList.remove('show');
            $('attendanceTableBody').innerHTML = '<tr class="empty-row"><td colspan="5"><i class="fa-solid fa-inbox"></i> No records yet. Activate the scanner to begin.</td></tr>';
            $('recordCount').textContent = '0 Scans';
                    $('scannerInstruction').textContent = 'Open Session Configuration, set up your session, then activate the scanner.';
            $('scan-result').classList.remove('show');
            try { await loadReferences(); } catch (error) { showToast(error.message, 'error'); }
        });
        $('errorRetryBtn')?.addEventListener('click', () => {
            const retry = state.errorRetry;
            hideErrorModal();
            if (retry) retry();
        });
               const dismissError = () => {
            state.dismissedErrorAt = state.shownErrorAt;
            const wasUnregistered = Boolean(state.errorRegister);
            hideErrorModal();
            // Cancel on an unregistered card also turns the ESP32's red LED off.
            if (wasUnregistered && state.errorDeviceId) clearDeviceError(state.errorDeviceId);
        };
        $('errorRegisterBtn')?.addEventListener('click', () => {
            const register = state.errorRegister;
            hideErrorModal();
            if (register) register();
        });
        $('errorCloseBtn')?.addEventListener('click', dismissError);
        $('errorBackdrop')?.addEventListener('click', dismissError);
        $('insNotBtn')?.addEventListener('click', openNotAttended);
        $('insNotYetBtn')?.addEventListener('click', openNotAttended);
        $('attendanceTableBody')?.addEventListener('click', event => {
            const removeBtn = event.target.closest('[data-remove]');
            if (removeBtn) removeScan(removeBtn.dataset.remove);
        });       $('notAttBody')?.addEventListener('click', event => {
            const excuseBtn = event.target.closest('[data-excuse]');
            const undoBtn = event.target.closest('[data-undo]');
            if (excuseBtn) openExcuse(excuseBtn.dataset.excuse);
            if (undoBtn) undoExcuse(undoBtn.dataset.undo);
        });
        $('excuseSaveBtn')?.addEventListener('click', saveExcuse);
        $('excuseCancelBtn')?.addEventListener('click', closeExcuse);
        $('excuseBackdrop')?.addEventListener('click', closeExcuse);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') closeExcuse();
        });
        $('notAttCloseBtn')?.addEventListener('click', closeNotAttended);
        $('notAttBackdrop')?.addEventListener('click', closeNotAttended);
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape') closeNotAttended();
        });
        $('modalCloseBtn')?.addEventListener('click', hideSummary);        
        $('modalBackdrop')?.addEventListener('click', hideSummary);
        $('summaryFilters')?.addEventListener('click', event => {
            const button = event.target.closest('button[data-filter]');
            if (!button) return;
            state.activeFilter = button.dataset.filter;
            $('summaryFilters').querySelectorAll('button').forEach(item => item.classList.toggle('active', item === button));
            renderSummaryTable();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && $('summaryCard').classList.contains('show')) hideSummary();
        });

        setPageLoading(true);
        // Start the active-session request now, in parallel with the reference data.
        const sessionReq = window.apiRequest('/attendance-sessions?status=ACTIVE');
        sessionReq.catch(() => {});
        try {
            await loadReferences();
            setPageLoading(true, 'Checking for active session…');
            await loadExistingActiveSession(sessionReq);
        } catch (error) {
            showScanResult(error.message, 'warning');
            showErrorModal('Could not load tracking data', error.message, () => location.reload());
        } finally {
            setPageLoading(false);
        }
    });
})();
