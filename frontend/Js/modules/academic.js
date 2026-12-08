(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const state = {
        academic: { academicYears: [], yearLevels: [], sections: [], subjects: [], teachers: [] },
        selectedAcademicYearId: null,
        selectedYearLevelId: null,
        selectedSectionId: null,
        selectedSubjectId: null,
        selectedSessionId: null,
        students: []
    };

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));

    function setSelect(select, rows, label, value = 'id', placeholder = 'All') {
        if (!select) return;
        const previous = select.value;
        select.innerHTML = `<option value="">${placeholder}</option>` + rows.map(row => `<option value="${row[value]}">${escapeHtml(label(row))}</option>`).join('');
        if (rows.some(row => String(row[value]) === String(previous))) select.value = previous;
    }

    function setBreadcrumb(parts) {
        $('breadcrumb').innerHTML = parts.map((part, index) => {
            const last = index === parts.length - 1;
            return `${index ? '<span class="crumb-sep">›</span>' : ''}<span class="${last ? 'crumb-current' : 'crumb-link'}">${escapeHtml(part)}</span>`;
        }).join('');
    }

    function showEmpty(host, message) {
        host.innerHTML = `<p class="empty-state">${escapeHtml(message)}</p>`;
    }

    function selectedYearLevel() {
        return state.academic.yearLevels.find(row => Number(row.id) === Number(state.selectedYearLevelId));
    }
    function selectedSection() {
        return state.academic.sections.find(row => Number(row.id) === Number(state.selectedSectionId));
    }
    function selectedSubject() {
        return state.academic.subjects.find(row => Number(row.id) === Number(state.selectedSubjectId));
    }

    async function loadData() {
        const [academic, students] = await Promise.all([
            window.apiRequest('/academic-data'),
            window.apiRequest('/students?per_page=500')
        ]);
        state.academic = academic;
        state.students = students.data || [];

        const academicYears = (academic.academicYears || []).filter(row => row.status === 'ACTIVE');
        const yearLevels = (academic.yearLevels || []).filter(row => row.status === 'ACTIVE');
        setSelect($('filter-academic-year'), academicYears, row => row.name, 'id', 'All Academic Years');
        setSelect($('filter-semester'), yearLevels, row => row.name, 'id', 'All Year Levels');

        const currentYear = academicYears.find(row => row.is_current) || academicYears[0];
        state.selectedAcademicYearId = $('filter-academic-year').value || currentYear?.id || null;
        state.selectedYearLevelId = $('filter-semester').value || null;
        state.selectedSectionId = null;
        state.selectedSubjectId = null;
        state.selectedSessionId = null;
        if (state.selectedAcademicYearId) $('filter-academic-year').value = state.selectedAcademicYearId;
        renderYearLevels();
        setBreadcrumb(['Academic Management']);
        clearDownstream();
    }

    function clearDownstream() {
        showEmpty($('subject-list'), 'Select a year level to view its sections.');
        showEmpty($('section-list'), 'Select a section to view its subjects.');
        showEmpty($('date-list'), 'Select a subject to view saved attendance sessions.');
        showEmpty($('attendance-detail'), 'Select a saved session to view attendance details.');
    }

    function renderYearLevels() {
        const host = $('department-list');
        const rows = (state.academic.yearLevels || []).filter(level => level.status === 'ACTIVE' && (!state.selectedYearLevelId || Number(level.id) === Number(state.selectedYearLevelId)));
        if (!rows.length) { showEmpty(host, 'No active year levels are registered in the database.'); return; }
        host.innerHTML = rows.map(level => {
            const sections = state.academic.sections.filter(section => section.status === 'ACTIVE' && Number(section.year_level_id) === Number(level.id) && (!state.selectedAcademicYearId || Number(section.academic_year_id) === Number(state.selectedAcademicYearId)));
            const students = state.students.filter(student => student.enrollment_status === 'ACTIVE' && Number(student.year_level_id) === Number(level.id) && (!state.selectedAcademicYearId || sections.some(section => Number(section.id) === Number(student.section_id))));
            return `<button type="button" class="dept-card ${Number(state.selectedYearLevelId) === Number(level.id) ? 'selected' : ''}" data-year-level="${level.id}">
                <div class="dept-card-icon">${escapeHtml(level.code || level.sort_order || '')}</div>
                <div class="dept-card-body"><h3>${escapeHtml(level.name)}</h3><p>${sections.length} active section(s)</p><span class="dept-card-count">${students.length} registered student(s)</span></div>
            </button>`;
        }).join('');
        host.querySelectorAll('[data-year-level]').forEach(button => button.addEventListener('click', () => {
            state.selectedYearLevelId = Number(button.dataset.yearLevel);
            state.selectedSectionId = null;
            state.selectedSubjectId = null;
            state.selectedSessionId = null;
            $('filter-semester').value = String(state.selectedYearLevelId);
            renderYearLevels();
            renderSections();
            showEmpty($('section-list'), 'Select a section to view its subjects.');
            showEmpty($('date-list'), 'Select a subject to view saved attendance sessions.');
            showEmpty($('attendance-detail'), 'Select a saved session to view attendance details.');
            setBreadcrumb(['Academic Management', selectedYearLevel()?.name || 'Year Level']);
        }));
    }

    function renderSections() {
        const host = $('subject-list');
        if (!state.selectedYearLevelId) { showEmpty(host, 'Select a year level to view its sections.'); return; }
        const rows = state.academic.sections.filter(section => section.status === 'ACTIVE' && Number(section.year_level_id) === Number(state.selectedYearLevelId) && (!state.selectedAcademicYearId || Number(section.academic_year_id) === Number(state.selectedAcademicYearId)));
        if (!rows.length) { showEmpty(host, 'No active sections are registered for this year level and academic year.'); return; }
        host.innerHTML = rows.map(section => {
            const count = state.students.filter(student => student.enrollment_status === 'ACTIVE' && Number(student.section_id) === Number(section.id)).length;
            return `<button type="button" class="subject-card ${Number(state.selectedSectionId) === Number(section.id) ? 'selected' : ''}" data-section="${section.id}">
                <div class="subject-card-header"><span class="subject-code">${escapeHtml(section.academic_year?.name || '')}</span></div>
                <h3 class="subject-name">${escapeHtml(section.name)}</h3>
                <div class="subject-meta"><div><i class="fa-solid fa-layer-group"></i>${escapeHtml(section.year_level?.name || selectedYearLevel()?.name || '')}</div><div><i class="fa-solid fa-users"></i>${count} student(s)</div></div>
            </button>`;
        }).join('');
        host.querySelectorAll('[data-section]').forEach(button => button.addEventListener('click', () => {
            state.selectedSectionId = Number(button.dataset.section);
            state.selectedSubjectId = null;
            state.selectedSessionId = null;
            renderSections();
            renderSubjects();
            showEmpty($('date-list'), 'Select a subject to view saved attendance sessions.');
            showEmpty($('attendance-detail'), 'Select a saved session to view attendance details.');
            setBreadcrumb(['Academic Management', selectedYearLevel()?.name || '', `Section ${selectedSection()?.name || ''}`]);
        }));
    }

    function renderSubjects() {
        const host = $('section-list');
        if (!state.selectedSectionId) { showEmpty(host, 'Select a section to view its subjects.'); return; }
        const rows = state.academic.subjects.filter(subject => subject.status === 'ACTIVE' && Number(subject.section_id) === Number(state.selectedSectionId));
        if (!rows.length) { showEmpty(host, 'No active subjects are assigned to this section.'); return; }
        host.innerHTML = rows.map(subject => `<button type="button" class="section-card ${Number(state.selectedSubjectId) === Number(subject.id) ? 'selected' : ''}" data-subject="${subject.id}">
            <div class="section-card-header"><h4>${escapeHtml(subject.name)}</h4><span class="subject-code">${escapeHtml(subject.code)}</span></div>
            <ul class="section-card-meta"><li><i class="fa-regular fa-user"></i>${escapeHtml(subject.teacher?.full_name || 'No teacher assigned')}</li><li><i class="fa-solid fa-book"></i>${Number(subject.units || 0)} unit(s)</li></ul>
        </button>`).join('');
        host.querySelectorAll('[data-subject]').forEach(button => button.addEventListener('click', () => {
            state.selectedSubjectId = Number(button.dataset.subject);
            state.selectedSessionId = null;
            renderSubjects();
            renderSessions();
            showEmpty($('attendance-detail'), 'Select a saved session to view attendance details.');
            setBreadcrumb(['Academic Management', selectedYearLevel()?.name || '', `Section ${selectedSection()?.name || ''}`, selectedSubject()?.name || 'Subject']);
        }));
    }

    async function renderSessions() {
        const host = $('date-list');
        if (!state.selectedSubjectId) { showEmpty(host, 'Select a subject to view saved attendance sessions.'); return; }
        showEmpty(host, 'Loading saved sessions...');
        try {
            const result = await window.apiRequest(`/attendance-sessions?section_id=${state.selectedSectionId}`);
            const rows = (result.data || []).filter(session => Number(session.subject_id) === Number(state.selectedSubjectId) && Number(session.academic_year_id) === Number(state.selectedAcademicYearId));
            if (!rows.length) { showEmpty(host, 'No attendance sessions have been saved for this subject yet.'); return; }
            host.innerHTML = rows.map(session => {
                const date = session.session_date ? new Date(`${String(session.session_date).slice(0, 10)}T00:00:00`).toLocaleDateString() : 'Date unavailable';
                const status = session.status || 'UNKNOWN';
                return `<button type="button" class="date-card ${Number(state.selectedSessionId) === Number(session.id) ? 'selected' : ''}" data-session="${session.id}">
                    <div class="date-card-header"><i class="fa-regular fa-calendar"></i>${escapeHtml(date)}</div>
                    <div class="date-card-stats"><span class="stat ${status === 'CLOSED' ? 'present' : status === 'ACTIVE' ? 'late' : 'absent'}">${escapeHtml(status)}</span><span class="stat">${escapeHtml((session.attendance_type || '').replace('_', ' '))}</span></div>
                    <div class="subject-meta"><div><i class="fa-regular fa-clock"></i>${escapeHtml(String(session.start_time || '').slice(0,5))} - ${escapeHtml(String(session.end_time || '').slice(0,5))}</div><div><i class="fa-solid fa-microchip"></i>${escapeHtml(session.device?.name || 'Device')}</div></div>
                </button>`;
            }).join('');
            host.querySelectorAll('[data-session]').forEach(button => button.addEventListener('click', () => {
                state.selectedSessionId = Number(button.dataset.session);
                renderSessions();
                renderAttendanceDetail();
                setBreadcrumb(['Academic Management', selectedYearLevel()?.name || '', `Section ${selectedSection()?.name || ''}`, selectedSubject()?.name || '', 'Attendance Detail']);
            }));
        } catch (error) { showEmpty(host, error.message); }
    }

    async function renderAttendanceDetail() {
        const host = $('attendance-detail');
        if (!state.selectedSessionId) { showEmpty(host, 'Select a saved session to view attendance details.'); return; }
        showEmpty(host, 'Loading attendance records from MySQL...');
        try {
            const result = await window.apiRequest(`/attendance-records?session_id=${state.selectedSessionId}&per_page=500`);
            const rows = result.data || [];
            if (!rows.length) { showEmpty(host, 'This session has no saved attendance records yet.'); return; }
            const present = rows.filter(row => row.status === 'PRESENT').length;
            const late = rows.filter(row => row.status === 'LATE').length;
            const absent = rows.filter(row => row.status === 'ABSENT').length;
            host.innerHTML = `<h3 class="attendance-detail-title">Saved Attendance Records — ${rows.length} record(s) · Present ${present} · Late ${late} · Absent ${absent}</h3>
                <div class="panel-card" style="overflow-x:auto;"><table class="data-table attendance-table"><thead><tr><th>Student ID</th><th>Student Name</th><th>Type</th><th>Scan Time</th><th>Status</th><th>Device</th></tr></thead><tbody>${rows.map(row => {
                    const status = row.status || '—';
                    const badge = status === 'PRESENT' || status === 'RECORDED' ? 'success' : status === 'LATE' ? 'warning' : 'danger';
                    const time = row.scanned_at ? new Date(row.scanned_at).toLocaleString() : '—';
                    return `<tr><td>${escapeHtml(row.student?.student_id)}</td><td>${escapeHtml(row.student?.full_name)}</td><td>${escapeHtml((row.attendance_type || '').replace('_', ' '))}</td><td>${escapeHtml(time)}</td><td><span class="badge ${badge}">${escapeHtml(status)}</span></td><td>${escapeHtml(row.device?.name || '—')}</td></tr>`;
                }).join('')}</tbody></table></div>`;
        } catch (error) { showEmpty(host, error.message); }
    }

    document.addEventListener('DOMContentLoaded', () => {
        $('filter-academic-year')?.addEventListener('change', () => {
            state.selectedAcademicYearId = $('filter-academic-year').value || null;
            state.selectedYearLevelId = $('filter-semester').value || null;
            state.selectedSectionId = null;
            state.selectedSubjectId = null;
            state.selectedSessionId = null;
            renderYearLevels();
            clearDownstream();
            setBreadcrumb(['Academic Management']);
        });
        $('filter-semester')?.addEventListener('change', () => {
            state.selectedYearLevelId = $('filter-semester').value || null;
            state.selectedSectionId = null;
            state.selectedSubjectId = null;
            state.selectedSessionId = null;
            renderYearLevels();
            clearDownstream();
            if (state.selectedYearLevelId) renderSections();
            setBreadcrumb(['Academic Management', selectedYearLevel()?.name || '']);
        });
        $('reset-data')?.addEventListener('click', async () => {
            try { await loadData(); }
            catch (error) { showEmpty($('department-list'), error.message); }
        });
        loadData().catch(error => {
            showEmpty($('department-list'), error.message);
            clearDownstream();
        });
    });
})();
