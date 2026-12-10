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
        keepOpenAfterSave: false,
        registrationTimer: null,
        registrationCommandId: null,
        registeredUid: ''
    };

    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));

    function showToast(message, type = 'success') {
        let toast = $('studentToast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'studentToast';
            toast.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:99999;padding:12px 18px;border-radius:8px;background:#18181b;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.18);max-width:360px;font-size:.9rem;';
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

     // Month filter removed as requested

    const deviceLabel = row => `${row.name} (${row.device_code})${row.is_online ? '' : ' – offline'}`;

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
        setOptions($('rfidDeviceSelect'), state.devices.filter(row => row.is_enabled), deviceLabel);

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
        
        // Hide search bar on logs tab
        const searchWrapper = $('studentListSearchWrapper');
        if (searchWrapper) {
            searchWrapper.style.display = (tab === 'students') ? 'flex' : 'none';
        }
        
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
            const photoUrl = student.profile_photo_url || student.photo_url || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(student.full_name) + '&background=random&color=fff&rounded=true';
            
            return `<tr>
                <td class="col-photo">
                    <div class="stu-avatar">
                        <img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(student.full_name)}" onerror="this.onerror=null; this.src='https://ui-avatars.com/api/?name=${encodeURIComponent(student.full_name)}&background=random&color=fff&rounded=true';">
                    </div>
                </td>
                <td>${escapeHtml(student.student_id)}</td>
                <td>${escapeHtml(student.full_name)}</td>
                <td>${escapeHtml(student.gender || '—')}</td>
                <td><span class="rfid-chip ${!student.active_rfid_card ? 'empty' : ''}">${escapeHtml(rfid)}</span></td>
                <td>${Number(student.attendance_records_count || 0)}</td>
                <td>${Number(student.absent_count || 0)}</td>
                <td>${Number(student.time_out_count || 0)}</td>
                <td><span class="status-pill ${active ? 'active' : 'inactive'}">${active ? 'Active' : 'Inactive'}</span></td>
                              <td>
                    <div class="row-actions">
                       <button type="button" class="icon-action" data-edit-student="${student.id}" title="Edit Student"><i class="fa-solid fa-pen"></i></button>
                        ${!student.active_rfid_card ? `<button type="button" class="icon-action attention" data-scan-rfid="${student.id}" title="Scan RFID"><i class="fa-solid fa-wifi"></i></button>` : ''}                        ${student.active_rfid_card ? `<button type="button" class="icon-action warn" data-deactivate-card="${student.active_rfid_card.id}" title="Deactivate RFID"><i class="fa-solid fa-id-card"></i></button>` : ''}
                        ${active ? `<button type="button" class="icon-action danger" data-archive-student="${student.id}" title="Deactivate Student"><i class="fa-solid fa-user-slash"></i></button>` : ''}
                    </div>
                </td>
            </tr>`;
        }).join('');
              tbody.querySelectorAll('[data-edit-student]').forEach(button => button.addEventListener('click', () => {
            const student = state.sectionStudents.find(row => Number(row.id) === Number(button.dataset.editStudent));
            if (student) openStudentModal(student);
        }));
             tbody.querySelectorAll('[data-scan-rfid]').forEach(button => button.addEventListener('click', async () => {
            const student = state.sectionStudents.find(row => Number(row.id) === Number(button.dataset.scanRfid));
            if (student) {
                state.rfidStudentId = student.id;
                state.editingStudent = student;
                await window.openRfidModal();
            }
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
                
                // Format Date properly instead of raw ISO string
                let date = selectedDate;
                const rawDate = record.session?.session_date || record.scanned_at;
                if (rawDate) {
                    date = new Date(rawDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
                }
                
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

    function setStudentModalMode(student) {
        $('addStudentModal').querySelector('.modal-header h2').textContent = student ? 'Update Student Record' : 'Enroll New Student';
        $('newStudentId').readOnly = Boolean(student);
    }

    function fillStudentForm(student = null) {
        const form = $('studentForm');
        form?.reset();
        state.editingStudent = student;
        state.registeredUid = '';
        setStudentModalMode(student);
        $('newStudentId').value = student?.student_id || '';
        $('newStudentName').value = student?.full_name || '';
        $('newStudentGender').value = student?.gender || 'Male';
        $('newStudentRfid').value = student?.active_rfid_card?.uid || '';
        $('newStudentPhotoPreview').innerHTML = student?.photo_url
            ? `<img src="${escapeHtml(student.photo_url)}" alt="Student photo" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;">`
            : '<i class="fa-solid fa-user"></i>';
        $('newStudentPhotoRemove').hidden = true;
        $('newStudentPhotoMsg').textContent = '';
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

    // Saves (creates or updates) the student shown in the modal.
    // When state.keepOpenAfterSave is true (Scan Tag on a new student) the modal
    // stays open and switches to "update" mode so Save Student will not duplicate it.
    window.addNewStudent = async function (event) {
        event?.preventDefault?.();
        const keepOpen = state.keepOpenAfterSave === true;
        state.keepOpenAfterSave = false;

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
            return null;
        }

        const submit = $('studentForm').querySelector('[type="submit"]');
        const oldText = submit.textContent;
        submit.disabled = true;
        submit.textContent = 'Saving...';
        try {
            const wasEditing = Boolean(state.editingStudent);
            const result = wasEditing
                ? await window.apiRequest(`/students/${state.editingStudent.id}`, { method: 'PUT', body: payload })
                : await window.apiRequest('/students', { method: 'POST', body: payload });
                     const student = result.student;

            // Upload the photo after saving, because the student ID is needed
            let photoError = '';
            const photo = $('newStudentPhoto')?.files[0];
            if (photo) {
                try {
                    const formData = new FormData();
                    formData.append('photo', photo);
                    const uploaded = await window.apiUpload(`/students/${student.id}/photo`, formData);
                    student.photo_url = uploaded.student.photo_url;
                    $('newStudentPhoto').value = '';
                } catch (error) {
                    photoError = error.message;
                }
            }

            if (keepOpen) {
                state.editingStudent = student;
                state.rfidStudentId = student.id;
                setStudentModalMode(student);
            } else {
                window.closeModal('addStudentModal');
                state.editingStudent = null;
            }
            if (photoError) {
                showToast(`Student saved, but the photo failed: ${photoError}`, 'error');
            } else {
            if (photoError) {
                showToast(`Student saved, but the photo failed: ${photoError}`, 'error');
            } else {
                showToast(wasEditing ? 'Student record updated.' : 'Student record saved to MySQL.');
            }
            }
            try { await loadStudentsForSection(); } catch (_) { /* list refresh is non-critical */ }
            return student;
        } catch (error) {
            showToast(error.message, 'error');
            return null;
        } finally {
            submit.disabled = false;
            submit.textContent = oldText;
        }
    };

    // ---------------- RFID registration ----------------
    async function loadDevices() {
        const result = await window.apiRequest('/devices');
        state.devices = result.devices || [];
        setOptions($('rfidDeviceSelect'), state.devices.filter(device => device.is_enabled), deviceLabel);
    }

    // active: 'waiting' | 'loading' | 'success'
    function setRfidState(active, title, text) {
        ['waiting', 'loading', 'success'].forEach(name => {
            $(`rfid${name[0].toUpperCase()}${name.slice(1)}State`)?.classList.toggle('active', name === active);
        });
        const panel = $(`rfid${active[0].toUpperCase()}${active.slice(1)}State`);
        if (!panel) return;
        const heading = panel.querySelector('h2');
        if (title && heading) heading.textContent = title;
        const paragraph = panel.querySelector('p:not(.scanned-tag-text)');
        if (text !== undefined && paragraph) paragraph.textContent = text;
    }

    function stopRegistrationPolling() {
        clearTimeout(state.registrationTimer);
        state.registrationTimer = null;
    }

    // Cancels a still-pending command so the ESP32 leaves registration mode.
    async function cancelRegistration() {
        stopRegistrationPolling();
        const id = state.registrationCommandId;
        state.registrationCommandId = null;
        if (!id) return;
        try { await window.apiRequest(`/device-commands/${id}/cancel`, { method: 'POST' }); }
        catch (_) { /* already finished or expired */ }
    }

    // Scan Tag button: save the student first if needed, then open the modal.
    window.openRfidModal = async function () {
        const button = $('startRfidRegistrationBtn');
        if (button?.disabled) return;

        if (state.editingStudent?.active_rfid_card) {
            showToast('This student already has an active RFID card. Use "Deactivate RFID" first to replace it.', 'warning');
            return;
        }

        if (button) button.disabled = true;
        try {
            if (!state.rfidStudentId) {
                state.keepOpenAfterSave = true;
                await window.addNewStudent({ preventDefault() {} });
                state.keepOpenAfterSave = false;
            }
            if (!state.rfidStudentId) return;   // saving failed; the toast already explained why
            await startRfidRegistration(state.rfidStudentId);
        } finally {
            if (button) button.disabled = false;
        }
    };

    async function startRfidRegistration(studentId) {
        try {
            // Show the modal right away; cancel the old command and refresh devices in parallel.
            window.openModal('rfidScanModal');
            state.registeredUid = '';
            $('scannedTagDisplay').textContent = '';
            setRfidState('loading', 'Connecting to scanner...', 'Sending registration mode to the ESP32.');
            await Promise.all([cancelRegistration(), loadDevices()]);

            const select = $('rfidDeviceSelect');
            if (!select.value) {
                const enabled = state.devices.filter(device => device.is_enabled);
                const pick = enabled.find(device => device.is_online) || enabled[0];
                if (pick) select.value = String(pick.id);
            }
            if (!select.value) throw new Error('No enabled ESP32 device is registered. Add or enable a device first.');
            const device = state.devices.find(row => String(row.id) === select.value);

            $('rfidRegistrationMessage').textContent = device && !device.is_online
                ? `${device.name} looks offline. Check its power and Wi-Fi; it will start as soon as it reconnects.`
                : '';

            const result = await window.apiRequest(`/students/${studentId}/rfid-registration`, {
                method: 'POST', body: { device_id: Number(select.value) }
            });
            state.rfidStudentId = studentId;
            state.registrationCommandId = result.command.id;
               const commandId = result.command.id;
            if (!$('rfidScanModal').classList.contains('active')) { cancelRegistration(); return; }  // closed while connecting
            pollRegistrationCommand(commandId);   // check right away, then keep polling
        } catch (error) {
            showToast(error.message, 'error');
            $('rfidRegistrationMessage').textContent = error.message;
            setRfidState('waiting', 'Registration not started', 'Close this window and try Scan Tag again.');
        }
    }

    function scheduleRegistrationPoll(commandId, delay = 500) {
        clearTimeout(state.registrationTimer);
        state.registrationTimer = setTimeout(() => pollRegistrationCommand(commandId), delay);
    }

    async function pollRegistrationCommand(commandId) {
        if (state.registrationCommandId !== commandId) return;
        try {
            const response = await window.apiRequest(`/device-commands/${commandId}`);
            if (state.registrationCommandId !== commandId) return;
            const command = response.command;
            state.pollErrors = 0;

            if (command.status === 'DELIVERED') {
                setRfidState('waiting', 'Scanner Ready', "The ESP32 is ready. Tap the student's RFID card on the reader now.");
                // A rejected card (e.g. already registered) keeps the command open: show why, then tap another card.
                $('rfidRegistrationMessage').textContent = command.result?.message || 'ESP32 is in registration mode.';
            } else if (command.status === 'COMPLETED') {
                stopRegistrationPolling();
                state.registrationCommandId = null;
                state.registeredUid = command.result?.uid || '';
                $('scannedTagDisplay').textContent = state.registeredUid || 'Registered';
                $('newStudentRfid').value = state.registeredUid;
                if (state.editingStudent) {
                    state.editingStudent.active_rfid_card = { id: command.result?.rfid_card_id, uid: state.registeredUid, status: 'ACTIVE' };
                }
                $('rfidRegistrationMessage').textContent = 'The RFID UID was read from the card and saved to the database.';
                setRfidState('success', 'Tag Scanned!');
                showToast('RFID card registered successfully.');
                try { await loadStudentsForSection(); } catch (_) { /* non-critical */ }
            } else if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(command.status)) {
                stopRegistrationPolling();
                state.registrationCommandId = null;
                const reason = command.result?.message || command.message || command.error_message || `RFID registration ${command.status.toLowerCase()}.`;
                $('rfidRegistrationMessage').textContent = reason;
                setRfidState('waiting', 'Registration failed', reason);
                showToast(reason, 'error');
            }
            // PENDING / DELIVERED: keep polling
            if (state.registrationCommandId === commandId) scheduleRegistrationPoll(commandId);
        } catch (error) {
            // One slow or failed request should not kill registration: stop after 3 in a row.
            state.pollErrors = (state.pollErrors || 0) + 1;
            if (state.registrationCommandId === commandId && state.pollErrors < 3) {
                scheduleRegistrationPoll(commandId, 1000);
                return;
            }
            stopRegistrationPolling();
            state.registrationCommandId = null;
            $('rfidRegistrationMessage').textContent = error.message;
            setRfidState('waiting', 'Registration stopped', 'Close this window and try Scan Tag again.');
        }
    }

    window.closeRfidModal = function () {
        cancelRegistration();
        window.closeModal('rfidScanModal');
    };

    window.applyRfidTag = function () {
        if (state.registeredUid) $('newStudentRfid').value = state.registeredUid;
        stopRegistrationPolling();
        state.registrationCommandId = null;
        window.closeModal('rfidScanModal');
    };

    document.addEventListener('DOMContentLoaded', async () => {
        
        $('studentSearchInput')?.addEventListener('input', (e) => {
            const term = e.target.value.toLowerCase();
            const rows = $('studentsTableBody').querySelectorAll('tr');
            rows.forEach(row => {
                const text = row.textContent.toLowerCase();
                row.style.display = text.includes(term) ? '' : 'none';
            });
        });

        // Auto-fetch logs when date changes
        $('logDateInput')?.addEventListener('change', () => {
            if (!$('tabContentLogs').classList.contains('hidden')) {
                renderAttendanceLogs();
            }
        });

        // Today button logic
        $('todayBtn')?.addEventListener('click', () => {
            $('logDateInput').value = new Date().toISOString().slice(0, 10);
            if (!$('tabContentLogs').classList.contains('hidden')) {
                renderAttendanceLogs();
            }
        });

        // Export to Excel (CSV) logic
        $('exportLogsBtn')?.addEventListener('click', () => {
            const table = $('logsTable');
            if (!table) return;
            
            const rows = table.querySelectorAll('tr');
            if (rows.length <= 1) {
                showToast('No data to export.', 'warning');
                return;
            }

            let csvContent = "";
            rows.forEach(row => {
                const cols = row.querySelectorAll('th, td');
                const rowData = Array.from(cols).map(col => {
                    let text = col.innerText.trim();
                    // Escape quotes and wrap in quotes if contains comma
                    text = text.replace(/"/g, '""');
                    if (text.includes(',') || text.includes('\n')) {
                        text = `"${text}"`;
                    }
                    return text;
                }).join(",");
                csvContent += rowData + "\r\n";
            });

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const link = document.createElement("a");
            const url = URL.createObjectURL(blob);
            link.setAttribute("href", url);
            link.setAttribute("download", `attendance_logs_${$('logDateInput').value || 'export'}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        });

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

        const photoInput = $('newStudentPhoto');
        const preview = $('newStudentPhotoPreview');
        const removeBtn = $('newStudentPhotoRemove');
        const photoMsg = $('newStudentPhotoMsg');

        photoInput?.addEventListener('change', () => {
            const file = photoInput.files[0];
            if (!file) return;
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
                photoInput.value = '';
                photoMsg.textContent = 'Choose a JPG, PNG or WebP image up to 2 MB.';
                return;
            }
            preview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="Preview" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
            photoMsg.textContent = file.name;
            removeBtn.hidden = false;
        });

        removeBtn?.addEventListener('click', () => {
            photoInput.value = '';
            const saved = state.editingStudent?.photo_url;
            preview.innerHTML = saved
                ? `<img src="${escapeHtml(saved)}" alt="Student photo" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
                : '<i class="fa-solid fa-user"></i>';
            photoMsg.textContent = '';
            removeBtn.hidden = true;
        });        $('rfidDeviceSelect')?.addEventListener('change', () => {
            // Picking another ESP32 while waiting restarts registration on that device.
            if (state.rfidStudentId && state.registrationCommandId && !state.registeredUid) {
                startRfidRegistration(state.rfidStudentId);
            }
        });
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
            if (event.target !== overlay) return;
            if (overlay.id === 'rfidScanModal') window.closeRfidModal();
            else overlay.classList.remove('active');
        }));

        try { await loadReferences(); }
        catch (error) { showToast(error.message, 'error'); }

        // Coming from Live Tracking with an unregistered card: open the Add Student form.
        const uid = new URLSearchParams(location.search).get('register_rfid');
        if (uid) {
            history.replaceState(null, '', location.pathname);
            openStudentModal(null);
            showToast(`Card ${uid} is not registered. Fill in the student details, then tap Scan Tag and tap the card.`, 'warning');
        }
    });
})();