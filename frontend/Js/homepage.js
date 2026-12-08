(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));

    function showPage(pageId, clickedLink) {
        document.querySelectorAll('.page-section').forEach(section => section.classList.toggle('active', section.id === pageId));
        document.querySelectorAll('.sidebar-menu .nav-item[data-target]').forEach(link => link.classList.toggle('active', link === clickedLink));
    }

    function relativeTime(value) {
        if (!value) return 'Time unavailable';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return value;
        const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
        if (seconds < 60) return 'Just now';
        if (seconds < 3600) return `${Math.floor(seconds / 60)} minute(s) ago`;
        if (seconds < 86400) return `${Math.floor(seconds / 3600)} hour(s) ago`;
        return date.toLocaleString();
    }

    function setStats(stats) {
        $('homeTotalStudents').textContent = Number(stats.total_students || 0).toLocaleString();
        $('homePresentToday').textContent = Number(stats.present_today || 0).toLocaleString();
        $('homeAbsentToday').textContent = Number(stats.absent_today || 0).toLocaleString();
        $('homeLateToday').textContent = Number(stats.late_today || 0).toLocaleString();
    }

    function renderBars(trend) {
        const host = $('homepageOverviewBars');
        const labels = trend.labels || [];
        const totals = labels.map((_, index) => Number(trend.present?.[index] || 0) + Number(trend.late?.[index] || 0) + Number(trend.absent?.[index] || 0));
        const max = Math.max(1, ...totals);
        host.innerHTML = totals.length
            ? totals.map((value, index) => `<div class="bar" title="${escapeHtml(labels[index])}: ${value} attendance records" style="height:${(value / max) * 100}%"></div>`).join('')
            : '<p class="empty-data">No attendance records have been saved in this period.</p>';
    }

    function renderActivity(scans) {
        const host = $('homepageRecentActivity');
        if (!scans.length) {
            host.innerHTML = '<li><div class="activity-info"><p>No RFID activity has been recorded yet.</p><span>Physical device scans will appear here.</span></div></li>';
            return;
        }
        host.innerHTML = scans.map(scan => {
            const accepted = scan.result === 'ACCEPTED';
            const person = scan.student?.full_name || (scan.uid ? `RFID ${scan.uid}` : 'Unknown card');
            const message = accepted ? 'RFID scan accepted' : `Scan rejected: ${scan.reason || 'Not authorized'}`;
            return `<li><div class="activity-icon${accepted ? '' : ' warning'}"><i class="fa-solid ${accepted ? 'fa-check' : 'fa-exclamation'}"></i></div><div class="activity-info"><p><strong>${escapeHtml(person)}</strong> — ${escapeHtml(message)}</p><span>${escapeHtml(relativeTime(scan.scanned_at))}</span></div></li>`;
        }).join('');
    }

    function renderStudents(students) {
        const host = $('homepageStudentsTableBody');
        if (!students.length) {
            host.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--c-gray-500);">No student records are registered yet.</td></tr>';
            return;
        }
        host.innerHTML = students.map(student => {
            const active = student.enrollment_status === 'ACTIVE';
            const academic = `${student.year_level?.name || '—'} / ${student.section?.name || '—'}`;
            return `<tr><td>${escapeHtml(student.student_id)}</td><td>${escapeHtml(student.full_name)}</td><td>${escapeHtml(academic)}</td><td><span class="badge ${active ? 'success' : 'danger'}">${active ? 'Active' : 'Inactive'}</span></td></tr>`;
        }).join('');
    }

    function renderRecords(records) {
        const host = $('homepageRecordsTableBody');
        if (!records.length) {
            host.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--c-gray-500);">No attendance records have been saved yet.</td></tr>';
            return;
        }
        host.innerHTML = records.map(record => {
            const date = record.session?.session_date ? String(record.session.session_date).slice(0, 10) : '—';
            const time = record.scanned_at ? new Date(record.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
            const isTimeIn = record.attendance_type === 'TIME_IN';
            const status = record.status || '—';
            const badge = status === 'PRESENT' || status === 'RECORDED' ? 'success' : status === 'LATE' ? 'warning' : 'danger';
            return `<tr><td>${escapeHtml(date)}</td><td>${escapeHtml(record.student?.full_name || '—')}</td><td>${escapeHtml(isTimeIn ? time : '—')}</td><td>${escapeHtml(isTimeIn ? '—' : time)}</td><td><span class="badge ${badge}">${escapeHtml(status)}</span></td></tr>`;
        }).join('');
    }

    function renderTracking(sessions, devices) {
        const active = sessions.find(session => session.status === 'ACTIVE');
        const host = $('homepageScannerStatus');
        if (!active) {
            $('homepageScannerTitle').textContent = 'Scanner Inactive';
            host.textContent = 'There is no active attendance session. Configure and activate a session in Live Tracking.';
            return;
        }
        const device = devices.find(item => Number(item.id) === Number(active.device_id));
        const online = Boolean(device?.is_online);
        $('homepageScannerTitle').textContent = 'Attendance Session Active';
        host.textContent = `${active.subject?.name || 'Subject'} · ${active.section?.name || 'Section'} · ${active.session_date} · ESP32 ${online ? 'ONLINE' : 'OFFLINE'}`;
    }

    async function loadHomepage() {
        try {
            const [dashboard, students, records, sessions, devices] = await Promise.all([
                window.apiRequest('/dashboard?range=7'),
                window.apiRequest('/students?per_page=100'),
                window.apiRequest('/attendance-records?per_page=100'),
                window.apiRequest('/attendance-sessions?status=ACTIVE'),
                window.apiRequest('/devices')
            ]);
            setStats(dashboard.stats || {});
            renderBars(dashboard.trend || {});
            renderActivity(dashboard.recent_scans || []);
            renderStudents(students.data || []);
            renderRecords(records.data || []);
            renderTracking(sessions.data || [], devices.devices || []);
        } catch (error) {
            $('homepageScannerTitle').textContent = 'Unable to load database data';
            $('homepageScannerStatus').textContent = error.message;
            $('homepageStudentsTableBody').innerHTML = `<tr><td colspan="4">${escapeHtml(error.message)}</td></tr>`;
            $('homepageRecordsTableBody').innerHTML = `<tr><td colspan="5">${escapeHtml(error.message)}</td></tr>`;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.sidebar-menu .nav-item[data-target]').forEach(link => {
            link.addEventListener('click', event => {
                event.preventDefault();
                showPage(link.dataset.target, link);
            });
        });
        $('homepageAddStudentBtn')?.addEventListener('click', () => { window.location.href = 'students.html'; });
        $('homepageExportBtn')?.addEventListener('click', async () => {
            try { await window.apiDownload('/reports/attendance.xlsx', 'rfid-attendance-report.xlsx'); }
            catch (error) { window.alert(error.message); }
        });
        $('homepageExportRecordsBtn')?.addEventListener('click', async () => {
            try { await window.apiDownload('/reports/attendance.xlsx', 'rfid-attendance-records.xlsx'); }
            catch (error) { window.alert(error.message); }
        });
        loadHomepage();
        window.setInterval(loadHomepage, 10000);
    });
})();
