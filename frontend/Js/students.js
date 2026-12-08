(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const state = {
        academic: { academicYears: [], yearLevels: [], sections: [], subjects: [], teachers: [] },
        students: [],
        sectionStudents: [],
        devices: [],
        currentSection: null,
        currentSubject: null,
        editingStudent: null,
        rfidStudentId: null,
        pendingRfidRegistration: false,
        registrationTimer: null,
        registeredUid: null
    };

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));

    function showToast(message, type = 'success') {
        let toast = $('studentToast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'studentToast';
            toast.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:9999;padding:12px 18px;border-radius:8px;background:#18181b;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.18);max-width:360px;font-size:.9rem;';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.style.background = type === 'error' ? '#991b1b' : type === 'warning' ? '#92400e' : '#18181b';
        toast.hidden = false;
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => { toast.hidden = true; }, 3500);
    }

    function setOptions(select, rows, label, value = 'id', placeholder = '— Select —') {
        if (!select) return;
        const current = select.value;
        select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + rows.map(row =>
            `<option value="${escapeHtml(row[value])}">${escapeHtml(label(row))}</option>`
        ).join('');
        if (rows.some(row => String(row[value]) === String(current))) select.value = current;
    }

    function getActiveAcademicYearId() {
        return $('studentsAcademicYearFilter')?.value || state.academic.academicYears.find(row => row.is_current)?.id || state.academic.academicYears[0]?.id || '';
    }

    function getSelectedYearLevelId() {
        return $('studentsYearLevelFilter')?.value || '';
    }

    function populateMonthFilter() {
        const select = $('logMonthSelect');
        if (!select) return;
        const current = new Date().getMonth() + 1;
        select.innerHTML = Array.from({ length: 12 }, (_, index) => {
            const month = index + 1;
            const label = new Date(2000, index, 1).toLocaleString(undefined, { month: 'long' });
            return `<option value="${month}">${label}</option>`;
        }).join('');
        select.value = String(current);
    }

    async function loadReferences() {
        const [academic, students, deviceResult] = await Promise.all([
            window.apiRequest('/academic-data'),
            window.apiRequest('/students?per_page=500'),
            window.apiRequest('/devices')
        ]);
        state.academic = academic;
        state.students = students.data || [];
        state.devices = deviceResult.devices || [];

        const years = [...(academic.academicYears || [])];
        setOptions($('studentsAcademicYearFilter'), years, row => row.name, 'id', 'All Academic Years');
        if (!$('studentsAcademicYearFilter').value) $('studentsAcademicYearFilter').value = getActiveAcademicYearId();
        setOptions($('studentsYearLevelFilter'), academic.yearLevels || [], row => row.name, 'id', 'All Year Levels');

        setOptions($('newSectionYearLevel'), (academic.yearLevels || []).filter(row => row.status === 'ACTIVE'), row => row.name);
        setOptions($('newSectionAcademicYear'), years.filter(row => row.status === 'ACTIVE'), row => row.name);
        setOptions($('newSubjectTeacher'), (academic.teachers || []).filter(row => row.status === 'ACTIVE'), row => row.full_name, 'id', '— No teacher assigned —');
        setOptions($('rfidDeviceSelect'), state.devices.filter(row => row.is_enabled), row => `${row.name} (${row.device_code})`);

        renderSections();
    }

    function sectionStudents(sectionId) {
        return state.students.filter(student => Number(student.section_id) === Number(sectionId) && student.enrollment_status === 'ACTIVE');
    }

    function renderSections() {
        const host = $('sectionsList');
        if (!host) return;
        const academicYearId = getActiveAcademicYearId();
        const yearLevelId = getSelectedYearLevelId();
        const activeSections = (state.academic.sections || []).filter(section =>
            section.status === 'ACTIVE' && String(section.academic_year_id) === String(academicYearId) &&
            (!yearLevelId || String(section.year_level_id) === String(yearLevelId))
        );

        if (!activeSections.length) {
            host.innerHTML = '<p class="empty-state">No active sections are registered for the selected academic year and year level.</p>';
            return;
        }

        const groups = (state.academic.yearLevels || []).filter(level => !yearLevelId || String(level.id) === String(yearLevelId));
        host.innerHTML = groups.map(level => {
            const rows = activeSections.filter(section => Number(section.year_level_id) === Number(level.id));
            if (!rows.length) return '';
            return `<h2 class="year-section-title">${escapeHtml(level.name)} - Sections</h2><div class="sections-grid">${rows.map(section => {
                const count = sectionStudents(section.id).length;
                return `<a href="#" class="section-card" data-section-id="${section.id}"><i class="fa-solid fa-users section-icon"></i><div class="section-info"><h3>${escapeHtml(section.name)}</h3><div class="student-count">${count} registered student(s)</div><div class="section-meta"><span>${escapeHtml(section.academic_year?.name || state.academic.academicYears.find(y => Number(y.id) === Number(section.academic_year_id))?.name || '')}</span><span>${escapeHtml(level.name)}</span></div></div></a>`;
            }).join('')}</div>`;
        }).join('');
        host.querySelectorAll('[data-section-id]').forEach(card => card.addEventListener('click', event => {
            window.openSection(event, Number(card.dataset.sectionId));
        }));
    }

    function showView(view) {
        ['sectionsView', 'subjectsView', 'subjectDetailView'].forEach(id => $(id)?.classList.toggle('hidden', id !== view));
    }

    window.openSection = function (event, sectionId) {
        event?.preventDefault();
        const section = state.academic.sections.find(row => Number(row.id) === Number(sectionId));
        if (!section) return;
        state.currentSection = section;
        state.currentSubject = null;
        document.querySelectorAll('.section-card').forEach(card => card.classList.toggle('active-section', Number(card.dataset.sectionId) === Number(sectionId)));
        showView('subjectsView');
        $('pageSubtitle').textContent = `Viewing Section: ${section.year_level?.name || ''} ${section.name}`;
        $('subjectViewTitle').textContent = `${section.year_level?.name || 'Year Level'} - ${section.name}`;
        $('backBtn').classList.remove('hidden');
        $('backBtnText').textContent = 'Back to Sections';
        $('actionBtnText').textContent = 'Add Subject';
        $('actionIcon').className = 'fa-solid fa-plus';
        renderSubjects();
    };

    function renderSubjects() {
        const host = $('subjectsList');
        if (!host || !state.currentSection) return;
        const subjects = (state.academic.subjects || []).filter(subject =>
            Number(subject.section_id) === Number(state.currentSection.id) && subject.status === 'ACTIVE'
        );
        if (!subjects.length) {
            host.innerHTML = '<p class="empty-state">No active subjects are assigned to this section yet.</p>';
            return;
        }
        host.innerHTML = subjects.map(subject => `
            <div class="subject-card" data-subject-id="${subject.id}">
                <div class="subject-title"><span class="status-dot"></span>${escapeHtml(subject.name)}</div>
                <div class="subject-details"><div class="detail-row"><i class="fa-solid fa-book"></i>${escapeHtml(subject.code)} · ${Number(subject.units || 0)} unit(s)</div></div>
                <div class="subject-footer"><div class="instructor"><i class="fa-regular fa-user"></i>${escapeHtml(subject.teacher?.full_name || 'No teacher assigned')}</div><div class="room"><i class="fa-solid fa-users"></i>${escapeHtml(state.currentSection.name)}</div></div>
            </div>`).join('');
        host.querySelectorAll('[data-subject-id]').forEach(card => card.addEventListener('click', () => openSubjectDetail(Number(card.dataset.subjectId))));
    }

    window.openSubjectDetail = async function (subjectId) {
        const subject = state.academic.subjects.find(row => Number(row.id) === Number(subjectId));
        if (!subject || !state.currentSection) return;
        state.currentSubject = subject;
        showView('subjectDetailView');
        $('pageSubtitle').textContent = `${subject.name} | Instructor: ${subject.teacher?.full_name || 'Not assigned'}`;
        $('studentsListTitle').textContent = `${subject.name} — Enrolled Students`;
        $('backBtnText').textContent = 'Back to Subjects';
        $('actionBtnText').textContent = 'Add Student';
        $('actionIcon').className = 'fa-solid fa-user-plus';
        $('logDateInput').value = new Date().toISOString().slice(0, 10);
        switchTab('students');
        await loadStudentsForSection();
    };

    window.handleBackNavigation = function () {
        if (!$('subjectDetailView').classList.contains('hidden')) {
            showView('subjectsView');
            $('pageSubtitle').textContent = `Viewing Section: ${state.currentSection?.name || ''}`;
            $('backBtnText').textContent = 'Back to Sections';
            $('actionBtnText').textContent = 'Add Subject';
        } else if (!$('subjectsView').classList.contains('hidden')) {
            showView('sectionsView');
            $('pageSubtitle').textContent = 'Manage registered students and their academic enrollment.';
            $('backBtn').classList.add('hidden');
            $('actionBtnText').textContent = 'Add Section';
            $('actionIcon').className = 'fa-solid fa-plus';
            state.currentSection = null;
            state.currentSubject = null;
        }
    };

    window.switchTab = function (tab) {
        $('tabStudentsBtn').classList.toggle('active', tab === 'students');
        $('tabLogsBtn').classList.toggle('active', tab === 'logs');
        $('tabContentStudents').classList.toggle('hidden', tab !== 'students');
        $('tabContentStudents').classList.toggle('active', tab === 'students');
        $('tabContentLogs').classList.toggle('hidden', tab !== 'logs');
        $('tabContentLogs').classList.toggle('active', tab === 'logs');
        if (tab === 'students') renderStudentsTable();
        if (tab === 'logs') renderAttendanceLogs();
    };

    async function loadStudentsForSection() {
        if (!state.currentSection) return;
        const result = await window.apiRequest(`/students?section_id=${state.currentSection.id}&per_page=500`);
        state.sectionStudents = result.data || [];
        renderStudentsTable();
    }

    function currentSubjectStudents() {
        return state.sectionStudents.filter(student =>
            Number(student.section_id) === Number(state.currentSection?.id) &&
            (!state.currentSubject || (student.subjects || []).some(subject => Number(subject.id) === Number(state.currentSubject.id)))
        );
    }

    function renderStudentsTable() {
        const tbody = $('studentsTableBody');
        if (!tbody) return;
        const students = currentSubjectStudents();
        if (!students.length) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--c-gray-500);">No students are enrolled in this subject.</td></tr>';
            return;
        }
        tbody.innerHTML = students.map(student => {
            const active = student.enrollment_status === 'ACTIVE';
            const rfid = student.active_rfid_card?.uid || 'Not registered';
            return `<tr>
                <td>${escapeHtml(student.student_id)}</td>
                <td>${escapeHtml(student.full_name)}</td>
                <td>${escapeHtml(student.gender || '—')}</td>
                <td style="font-family:monospace;font-weight:600;">${escapeHtml(rfid)}</td>
                <td>${Number(student.attendance_records_count || 0)}</td>
                <td>${Number(student.absent_count || 0)}</td>
                <td>${Number(student.time_out_count || 0)}</td>
                <td><span style="color:${active ? 'var(--c-success)' : 'var(--c-danger)'};font-weight:600;font-size:.85rem;">${active ? 'Active' : 'Inactive'}</span></td>
                <td><button type="button" class="btn-outline" data-edit-student="${student.id}" style="padding:6px 9px;">Edit</button>
                    ${student.active_rfid_card ? `<button type="button" class="btn-outline" data-deactivate-card="${student.active_rfid_card.id}" style="padding:6px 9px;margin-top:4px;">Deactivate RFID</button>` : ''}
                    ${active ? `<button type="button" class="btn-outline" data-archive-student="${student.id}" style="padding:6px 9px;margin-top:4px;">Deactivate Student</button>` : ''}
                </td>
            </tr>`;
        }).join('');
        tbody.querySelectorAll('[data-edit-student]').forEach(button => button.addEventListener('click', () => {
            const student = state.sectionStudents.find(row => Number(row.id) === Number(button.dataset.editStudent));
            if (student) openStudentModal(student);
        }));
        tbody.querySelectorAll('[data-deactivate-card]').forEach(button => button.addEventListener('click', async () => {
            const reason = window.prompt('Reason for deactivating this RFID card:');
            if (!reason || reason.trim().length < 3) return;
            try {
                await window.apiRequest(`/rfid-cards/${button.dataset.deactivateCard}/status`, { method: 'PATCH', body: { status: 'INACTIVE', reason: reason.trim() } });
                await loadStudentsForSection();
                showToast('RFID card deactivated. You can now register a replacement card.');
            } catch (error) { showToast(error.message, 'error'); }
        }));
        tbody.querySelectorAll('[data-archive-student]').forEach(button => button.addEventListener('click', async () => {
            if (!window.confirm('Deactivate this student account? Attendance history will be retained.')) return;
            try {
                await window.apiRequest(`/students/${button.dataset.archiveStudent}`, { method: 'DELETE' });
                await loadStudentsForSection();
                showToast('Student deactivated. Attendance history was retained.');
            } catch (error) { showToast(error.message, 'error'); }
        }));
    }

    window.renderAttendanceLogs = async function () {
        const tbody = $('logsTableBody');
        if (!tbody || !state.currentSection || !state.currentSubject) return;
        const selectedDate = $('logDateInput').value;
        if (!selectedDate) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--c-gray-500);">Please select a date to view logs.</td></tr>';
            return;
        }
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Loading saved attendance records...</td></tr>';
        try {
            const query = new URLSearchParams({
                section_id: state.currentSection.id,
                subject_id: state.currentSubject.id,
                date_from: selectedDate,
                date_to: selectedDate,
                per_page: 500
            });
            const result = await window.apiRequest(`/attendance-records?${query}`);
            const rows = result.data || [];
            if (!rows.length) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--c-gray-500);">No saved attendance records found for this date.</td></tr>';
                return;
            }
            tbody.innerHTML = rows.map(record => {
                const status = record.status || '—';
                const badge = status === 'PRESENT' || status === 'RECORDED' ? 'success' : status === 'LATE' ? 'warning' : 'danger';
                const date = record.session?.session_date || selectedDate;
                const time = record.scanned_at ? new Date(record.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
                return `<tr><td>${escapeHtml(record.student?.student_id)}</td><td>${escapeHtml(record.student?.full_name)}</td><td>${escapeHtml(date)}</td><td style="font-weight:600;">${escapeHtml(time)}</td><td><span class="badge ${badge}">${escapeHtml(status)}</span></td></tr>`;
            }).join('');
        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--c-danger);">${escapeHtml(error.message)}</td></tr>`;
        }
    };

    window.openModal = id => $(id)?.classList.add('active');
    window.closeModal = id => $(id)?.classList.remove('active');

    window.openModalBasedOnView = function () {
        if (!$('sectionsView').classList.contains('hidden')) {
            setOptions($('newSectionYearLevel'), state.academic.yearLevels.filter(row => row.status === 'ACTIVE'), row => row.name);
            setOptions($('newSectionAcademicYear'), state.academic.academicYears.filter(row => row.status === 'ACTIVE'), row => row.name);
            if (state.currentSection) $('newSectionYearLevel').value = state.currentSection.year_level_id;
            $('newSectionAcademicYear').value = getActiveAcademicYearId();
            openModal('addSectionModal');
        } else if (!$('subjectsView').classList.contains('hidden')) {
            setOptions($('newSubjectTeacher'), state.academic.teachers.filter(row => row.status === 'ACTIVE'), row => row.full_name, 'id', '— No teacher assigned —');
            openModal('addSubjectModal');
        } else {
            openStudentModal(null);
        }
    };

    function fillStudentForm(student = null) {
        const form = $('studentForm');
        form?.reset();
        state.editingStudent = student;
        $('addStudentModal').querySelector('.modal-header h2').textContent = student ? 'Update Student Record' : 'Enroll New Student';
        $('newStudentId').value = student?.student_id || '';
        $('newStudentId').readOnly = Boolean(student);
        $('newStudentName').value = student?.full_name || '';
        $('newStudentGender').value = student?.gender || 'Male';
        $('newStudentRfid').value = student?.active_rfid_card?.uid || '';

        const yearLevels = state.academic.yearLevels.filter(row => row.status === 'ACTIVE');
        const sections = state.academic.sections.filter(row => row.status === 'ACTIVE');
        setOptions($('newStudentYearLevel'), yearLevels, row => row.name);
        setOptions($('newStudentSection'), sections, row => `${row.year_level?.name || ''} - ${row.name} (${row.academic_year?.name || ''})`);
        if (student) {
            $('newStudentYearLevel').value = student.year_level_id;
            $('newStudentSection').value = student.section_id;
        } else if (state.currentSection) {
            $('newStudentYearLevel').value = state.currentSection.year_level_id;
            $('newStudentSection').value = state.currentSection.id;
        }
        refreshStudentSubjects(student?.subjects?.map(subject => String(subject.id)) || (state.currentSubject ? [String(state.currentSubject.id)] : []));
        state.pendingRfidRegistration = false;
        state.rfidStudentId = student?.id || null;
        openModal('addStudentModal');
    }

    function refreshStudentSubjects(selected = []) {
        const sectionId = $('newStudentSection')?.value;
        const rows = state.academic.subjects.filter(subject => Number(subject.section_id) === Number(sectionId) && subject.status === 'ACTIVE');
        const select = $('newStudentSubjects');
        if (!select) return;
        select.innerHTML = rows.map(subject => `<option value="${subject.id}" ${selected.includes(String(subject.id)) ? 'selected' : ''}>${escapeHtml(subject.code)} - ${escapeHtml(subject.name)}</option>`).join('');
    }

    function openStudentModal(student) { fillStudentForm(student); }

    window.addNewStudent = async function (event) {
        event.preventDefault();
        const selectedSubjects = Array.from($('newStudentSubjects').selectedOptions).map(option => Number(option.value));
        const payload = {
            student_id: $('newStudentId').value.trim(),
            full_name: $('newStudentName').value.trim(),
            gender: $('newStudentGender').value,
            year_level_id: Number($('newStudentYearLevel').value),
            section_id: Number($('newStudentSection').value),
            enrollment_status: 'ACTIVE',
            subject_ids: selectedSubjects
        };
        if (!payload.student_id || !payload.full_name || !payload.year_level_id || !payload.section_id) {
            showToast('Complete the student ID, name, year level and section.', 'warning');
            return;
        }

        const submit = $('studentForm').querySelector('[type="submit"]');
        const oldText = submit.textContent;
        submit.disabled = true;
        submit.textContent = 'Saving...';
        try {
            let student;
            if (state.editingStudent) {
                const result = await window.apiRequest(`/students/${state.editingStudent.id}`, { method: 'PUT', body: payload });
                student = result.student;
            } else {
                const result = await window.apiRequest('/students', { method: 'POST', body: payload });
                student = result.student;
            }
            window.closeModal('addStudentModal');
            showToast(state.editingStudent ? 'Student record updated.' : 'Student record saved to MySQL.');
            const shouldRegister = state.pendingRfidRegistration;
            state.editingStudent = null;
            await loadStudentsForSection();
            if (shouldRegister && student?.id) {
                state.rfidStudentId = student.id;
                await startRfidRegistration(student.id);
            }
        } catch (error) {
            showToast(error.message, 'error');
        } finally {
            submit.disabled = false;
            submit.textContent = oldText;
        }
    };

    async function loadDevices() {
        const result = await window.apiRequest('/devices');
        state.devices = result.devices || [];
        setOptions($('rfidDeviceSelect'), state.devices.filter(device => device.is_enabled), row => `${row.name} (${row.device_code})`);
    }

    function setRfidState(active) {
        $('rfidWaitingState').classList.toggle('active', active === 'waiting');
        $('rfidLoadingState').classList.toggle('active', active === 'loading');
        $('rfidSuccessState').classList.toggle('active', active === 'success');
    }

    window.openRfidModal = async function () {
        if (!state.rfidStudentId) {
            state.pendingRfidRegistration = true;
            showToast('Save the student record first. The system will then request a real RFID scan.', 'warning');
            return;
        }
        await startRfidRegistration(state.rfidStudentId);
    };

    async function startRfidRegistration(studentId) {
        try {
            await loadDevices();
            if (!$('rfidDeviceSelect').value) throw new Error('No enabled ESP32 device is registered. Add or enable a device first.');
            window.openModal('rfidScanModal');
            setRfidState('waiting');
            $('rfidRegistrationMessage').textContent = 'Waiting for the ESP32 to enter RFID registration mode...';
            $('scannedTagDisplay').textContent = '';
            const result = await window.apiRequest(`/students/${studentId}/rfid-registration`, {
                method: 'POST', body: { device_id: Number($('rfidDeviceSelect').value) }
            });
            $('rfidRegistrationMessage').textContent = result.message || 'Tap the physical RFID card on the reader.';
            setRfidState('loading');
            state.rfidStudentId = studentId;
            clearInterval(state.registrationTimer);
            state.registrationTimer = setInterval(() => pollRegistrationCommand(result.command.id), 1500);
        } catch (error) {
            showToast(error.message, 'error');
            $('rfidRegistrationMessage').textContent = error.message;
            setRfidState('waiting');
        }
    }

    async function pollRegistrationCommand(commandId) {
        try {
            const response = await window.apiRequest(`/device-commands/${commandId}`);
            const command = response.command;
            if (command.status === 'COMPLETED') {
                clearInterval(state.registrationTimer);
                state.registrationTimer = null;
                state.registeredUid = command.result?.uid || '';
                $('scannedTagDisplay').textContent = state.registeredUid || 'Registered';
                $('rfidRegistrationMessage').textContent = 'The physical RFID UID has been registered and saved to the database.';
                setRfidState('success');
                showToast('RFID card registered successfully.');
                await loadStudentsForSection();
            } else if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(command.status)) {
                clearInterval(state.registrationTimer);
                state.registrationTimer = null;
                setRfidState('waiting');
                $('rfidRegistrationMessage').textContent = command.result?.message || `RFID registration ${command.status.toLowerCase()}. Start again if needed.`;
            }
        } catch (error) {
            clearInterval(state.registrationTimer);
            state.registrationTimer = null;
            setRfidState('waiting');
            $('rfidRegistrationMessage').textContent = error.message;
        }
    }

    window.closeRfidModal = function () {
        clearInterval(state.registrationTimer);
        state.registrationTimer = null;
        window.closeModal('rfidScanModal');
    };

    window.applyRfidTag = function () {
        if (state.registeredUid) $('newStudentRfid').value = state.registeredUid;
        window.closeRfidModal();
    };

    document.addEventListener('DOMContentLoaded', async () => {
        populateMonthFilter();
        $('studentsAcademicYearFilter')?.addEventListener('change', renderSections);
        $('studentsYearLevelFilter')?.addEventListener('change', renderSections);
        $('newStudentSection')?.addEventListener('change', () => refreshStudentSubjects());
        $('newStudentYearLevel')?.addEventListener('change', () => {
            const selectedLevel = $('newStudentYearLevel').value;
            const validSections = state.academic.sections.filter(section => String(section.year_level_id) === String(selectedLevel) && section.status === 'ACTIVE' && String(section.academic_year_id) === String(getActiveAcademicYearId()));
            setOptions($('newStudentSection'), validSections, row => `${row.name} (${row.academic_year?.name || ''})`);
            refreshStudentSubjects();
        });
        $('startRfidRegistrationBtn')?.addEventListener('click', () => window.openRfidModal());
        $('sectionForm')?.addEventListener('submit', async event => {
            event.preventDefault();
            try {
                await window.apiRequest('/sections', { method: 'POST', body: {
                    academic_year_id: Number($('newSectionAcademicYear').value),
                    year_level_id: Number($('newSectionYearLevel').value),
                    name: $('newSectionName').value.trim()
                }});
                window.closeModal('addSectionModal');
                $('sectionForm').reset();
                await loadReferences();
                showToast('Section saved to MySQL.');
            } catch (error) { showToast(error.message, 'error'); }
        });
        $('subjectForm')?.addEventListener('submit', async event => {
            event.preventDefault();
            if (!state.currentSection) return;
            try {
                await window.apiRequest('/subjects', { method: 'POST', body: {
                    academic_year_id: Number(state.currentSection.academic_year_id),
                    year_level_id: Number(state.currentSection.year_level_id),
                    section_id: Number(state.currentSection.id),
                    teacher_id: $('newSubjectTeacher').value ? Number($('newSubjectTeacher').value) : null,
                    code: $('newSubjectCode').value.trim(),
                    name: $('newSubjectName').value.trim(),
                    units: Number($('newSubjectUnits').value || 3)
                }});
                window.closeModal('addSubjectModal');
                $('subjectForm').reset();
                const result = await window.apiRequest('/academic-data');
                state.academic = result;
                renderSubjects();
                showToast('Subject saved to MySQL.');
            } catch (error) { showToast(error.message, 'error'); }
        });
        document.querySelectorAll('.modal-overlay').forEach(overlay => overlay.addEventListener('click', event => {
            if (event.target === overlay) overlay.classList.remove('active');
        }));

        try { await loadReferences(); }
        catch (error) { showToast(error.message, 'error'); }
    });
})();
