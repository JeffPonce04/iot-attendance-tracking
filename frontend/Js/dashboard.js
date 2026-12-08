(function () {
    'use strict';

    const css = getComputedStyle(document.documentElement);
    const COLORS = {
        black: '#18181b', gray: '#a1a1aa', grid: '#f4f4f5',
        green: css.getPropertyValue('--c-success').trim() || '#10b981',
        amber: css.getPropertyValue('--c-warning').trim() || '#f59e0b',
        red: css.getPropertyValue('--c-danger').trim() || '#ef4444'
    };
    const charts = {};
    let activeRange = 7;
    let latestDashboard = null;

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));

    function animateValue(element, value, decimals = 0, suffix = '') {
        if (!element) return;
        const target = Number(value || 0);
        const start = performance.now();
        const duration = 700;
        (function tick(now) {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 4);
            element.textContent = (target * eased).toLocaleString(undefined, {
                minimumFractionDigits: decimals,
                maximumFractionDigits: decimals
            }) + suffix;
            if (progress < 1) requestAnimationFrame(tick);
        })(start);
    }

    function setKpi(index, value, label) {
        const kpis = document.querySelectorAll('.kpi');
        const kpi = kpis[index];
        if (!kpi) return;
        const number = kpi.querySelector('.kpi-value');
        const fill = kpi.querySelector('.progress-fill');
        const title = kpi.querySelector('.kpi-label');
        if (title && label) title.textContent = label;
        animateValue(number, value, 1, '%');
        if (fill) {
            fill.dataset.width = String(Math.max(0, Math.min(100, Number(value || 0))));
            requestAnimationFrame(() => { fill.style.width = `${fill.dataset.width}%`; });
        }
    }

    function updateStats(stats) {
        const values = [
            stats.total_students,
            stats.present_today,
            stats.absent_today,
            stats.late_today
        ];
        document.querySelectorAll('.stats-grid .stat-card .stat-value').forEach((element, index) => {
            animateValue(element, values[index] || 0);
        });

        const eligible = Number(stats.eligible_attendance_slots_today || 0);
        const present = Number(stats.present_today || 0);
        const late = Number(stats.late_today || 0);
        const absent = Number(stats.absent_today || 0);
        const attended = present + late;
        const punctuality = attended > 0 ? (present / attended) * 100 : 0;
        const absenceRate = eligible > 0 ? (absent / eligible) * 100 : 0;

        setKpi(0, Number(stats.attendance_rate || 0), 'Attendance Rate');
        setKpi(1, punctuality, 'Punctuality Rate');
        setKpi(2, absenceRate, 'Absence Rate');
    }

    function formatDay(value) {
        const date = new Date(`${value}T00:00:00`);
        return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }

    function chartBaseOptions() {
        return {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 650 },
            plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } } },
            scales: {
                x: { grid: { display: false } },
                y: { grid: { color: COLORS.grid }, beginAtZero: true }
            }
        };
    }

    function updateChart(key, canvasId, config) {
        const canvas = document.getElementById(canvasId);
        if (!canvas || !window.Chart) return;
        if (charts[key]) {
            charts[key].data = config.data;
            charts[key].options = config.options;
            charts[key].update();
        } else {
            charts[key] = new Chart(canvas, config);
        }
    }

    function buildCharts(data) {
        const trend = data.trend || { labels: [], present: [], late: [], absent: [] };
        const trendOptions = chartBaseOptions();
        trendOptions.interaction = { mode: 'index', intersect: false };
        updateChart('trend', 'trendChart', {
            type: 'line',
            data: {
                labels: (trend.labels || []).map(formatDay),
                datasets: [
                    { label: 'Present', data: trend.present || [], borderColor: COLORS.black, backgroundColor: 'rgba(24,24,27,.08)', tension: .35, borderWidth: 2.5, pointRadius: 3, fill: true },
                    { label: 'Absent', data: trend.absent || [], borderColor: COLORS.red, backgroundColor: COLORS.red, tension: .35, borderWidth: 2, pointRadius: 3 },
                    { label: 'Late', data: trend.late || [], borderColor: COLORS.amber, backgroundColor: COLORS.amber, tension: .35, borderWidth: 2, pointRadius: 3 }
                ]
            },
            options: trendOptions
        });

        const distribution = data.year_level_distribution || [];
        updateChart('course', 'courseChart', {
            type: 'doughnut',
            data: {
                labels: distribution.map(row => row.label),
                datasets: [{ data: distribution.map(row => Number(row.value || 0)), backgroundColor: [COLORS.black, '#52525b', COLORS.gray, '#d4d4d8', '#a1a1aa'], borderWidth: 3, borderColor: '#fff', hoverOffset: 8 }]
            },
            options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } } } }
        });

        const hourly = data.hourly || { labels: [], values: [] };
        const max = Math.max(0, ...(hourly.values || []).map(Number));
        updateChart('hours', 'hoursChart', {
            type: 'bar',
            data: {
                labels: hourly.labels || [],
                datasets: [{ label: 'Scans', data: hourly.values || [], borderRadius: 6, backgroundColor: (hourly.values || []).map(v => Number(v) === max && max > 0 ? COLORS.black : '#d4d4d8') }]
            },
            options: { ...chartBaseOptions(), plugins: { legend: { display: false } } }
        });
    }

    function buildRankList(rows) {
        const host = document.getElementById('rankList');
        if (!host) return;
        if (!rows.length) {
            host.innerHTML = '<li class="empty-data">No attendance sessions have been recorded today.</li>';
            return;
        }
        host.innerHTML = [...rows].sort((a, b) => Number(b.rate) - Number(a.rate)).map(row => {
            const rate = Math.max(0, Math.min(100, Number(row.rate || 0)));
            const tone = rate >= 90 ? 'ok' : rate < 70 ? 'bad' : '';
            return `<li><div class="rank-top"><span>${escapeHtml(row.label)}</span><span>${rate.toFixed(1)}% (${Number(row.attended || 0)}/${Number(row.eligible || 0)})</span></div><div class="progress"><div class="progress-fill ${tone}" style="width:${rate}%"></div></div></li>`;
        }).join('');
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

    function renderRecentActivity(scans) {
        const lists = [document.getElementById('recentActivityList'), document.getElementById('recentActivityListBottom')].filter(Boolean);
        const rows = scans || [];
        const html = rows.length ? rows.map(scan => {
            const accepted = scan.result === 'ACCEPTED';
            const duplicate = scan.result === 'DUPLICATE';
            const person = scan.student?.full_name || (scan.uid ? `RFID ${scan.uid}` : 'Unknown card');
            const message = accepted ? 'RFID scan accepted' : duplicate ? 'Duplicate scan' : `Scan rejected: ${scan.reason || 'Not authorized'}`;
            const iconClass = accepted ? '' : ' warning';
            const icon = accepted ? 'fa-check' : duplicate ? 'fa-copy' : 'fa-exclamation';
            return `<li><div class="activity-icon${iconClass}"><i class="fa-solid ${icon}"></i></div><div class="activity-info"><p><strong>${escapeHtml(person)}</strong> — ${escapeHtml(message)}</p><span>${escapeHtml(relativeTime(scan.scanned_at))}</span></div></li>`;
        }).join('') : '<li><div class="activity-info"><p>No RFID activity has been recorded yet.</p><span>Real device scans will appear here.</span></div></li>';
        lists.forEach(list => { list.innerHTML = html; });
    }

    function renderOverviewBars(trend) {
        const host = document.getElementById('overviewBars');
        if (!host) return;
        const labels = trend.labels || [];
        const totals = labels.map((_, index) => Number(trend.present?.[index] || 0) + Number(trend.late?.[index] || 0) + Number(trend.absent?.[index] || 0));
        const max = Math.max(1, ...totals);
        host.innerHTML = totals.map((value, index) => `<div class="bar" title="${escapeHtml(formatDay(labels[index]))}: ${value} records" style="height:${Math.max(0, (value / max) * 100)}%"></div>`).join('');
        if (!totals.length) host.innerHTML = '<p class="empty-data">No attendance records in this period.</p>';
    }

    function removeSkeletons() {
        document.querySelectorAll('.skeleton').forEach(element => element.classList.remove('skeleton'));
    }

    async function loadDashboard(range = activeRange) {
        activeRange = Number(range) === 30 ? 30 : 7;
        const subtitle = document.querySelector('.page-header p');
        try {
            const data = await window.apiRequest(`/dashboard?range=${activeRange}`);
            latestDashboard = data;
            updateStats(data.stats || {});
            buildCharts(data);
            buildRankList(data.year_level_performance || []);
            renderRecentActivity(data.recent_scans || []);
            renderOverviewBars(data.trend || {});
            removeSkeletons();
            if (subtitle) subtitle.textContent = `Database summary generated ${new Date(data.generated_at).toLocaleString()}. Values update from saved attendance records.`;
        } catch (error) {
            removeSkeletons();
            if (subtitle) subtitle.textContent = `Unable to load database dashboard: ${error.message}`;
            document.getElementById('rankList').innerHTML = `<li class="empty-data">${escapeHtml(error.message)}</li>`;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.getElementById('rangeToggle')?.addEventListener('click', event => {
            const button = event.target.closest('button[data-range]');
            if (!button) return;
            document.querySelectorAll('#rangeToggle button').forEach(item => item.classList.toggle('active', item === button));
            loadDashboard(button.dataset.range);
        });

        document.getElementById('labelToggle')?.addEventListener('click', event => {
            const on = document.body.classList.toggle('show-labels');
            event.currentTarget.innerHTML = `<i class="fa-solid fa-tag"></i> ${on ? 'Hide' : 'Show'} Labels`;
        });

        document.getElementById('exportDashboardBtn')?.addEventListener('click', async () => {
            try {
                const end = new Date();
                const start = new Date();
                start.setDate(end.getDate() - activeRange + 1);
                const dateFrom = start.toISOString().slice(0, 10);
                const dateTo = end.toISOString().slice(0, 10);
                await window.apiDownload(`/reports/attendance.xlsx?date_from=${dateFrom}&date_to=${dateTo}`, 'rfid-attendance-report.xlsx');
            } catch (error) { window.alert(error.message); }
        });

        loadDashboard(7);
        window.setInterval(() => loadDashboard(activeRange), 10000);
    });
})();
