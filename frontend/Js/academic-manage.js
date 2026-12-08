/* =========================================
   MANAGE SECTIONS & SUBJECTS – Students page
   Load AFTER students.js.
   Edit or archive sections and subjects using the existing API:
   PATCH /sections/{id}, DELETE /sections/{id}
   PATCH /subjects/{id}, DELETE /subjects/{id}
   ========================================= */
(function () {
    'use strict';
    if (typeof window.apiRequest !== 'function') return;

    const $ = id => document.getElementById(id);
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const state = { mode: 'sections', data: null, editing: null, showArchived: false, changed: false, filters: {} };

    // ---------- Modal shell ----------
    const overlay = document.createElement('div');
    overlay.className = 'am-overlay';
    overlay.innerHTML = `
        <div class="am-modal" role="dialog" aria-modal="true" aria-labelledby="amTitle">
            <div class="am-head">
                <h2 id="amTitle">Manage sections</h2>
                <button type="button" class="am-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <p class="am-msg" id="amMsg" aria-live="polite"></p>
            <div class="am-body" id="amBody"></div>
        </div>`;
    document.body.appendChild(overlay);
    const body = $('amBody');
    const msg = $('amMsg');

    function say(text, ok = false) {
        msg.textContent = text || '';
        msg.className = 'am-msg' + (text ? (ok ? ' ok' : ' err') : '');
    }

    function open(mode) {
        state.mode = mode;
        state.editing = null;
        say('');
        overlay.classList.add('open');
        load();
    }

    function close() {
        overlay.classList.remove('open');
        // Reload so the grids show the changes (cache was cleared by the save).
        if (state.changed) location.reload();
    }

    async function load() {
        $('amTitle').textContent = state.mode === 'sections' ? 'Manage sections' : 'Manage subjects';
        body.innerHTML = '<p class="am-empty">Loading…</p>';
        try {
            state.data = await window.apiRequest('/academic-data');
            render();
        } catch (error) {
            body.innerHTML = `<p class="am-empty">${esc(error.message)}</p>`;
        }
    }

    // ---------- Helpers ----------
    const options = (items, selected, label, allText) =>
        (allText !== undefined ? `<option value="">${esc(allText)}</option>` : '') +
        items.map(i => `<option value="${i.id}" ${String(i.id) === String(selected ?? '') ? 'selected' : ''}>${esc(label(i))}</option>`).join('');

    const sectionLabel = s => `${s.name} (${s.year_level?.name ?? ''}, ${s.academic_year?.name ?? ''})`;
    const badge = status => `<span class="am-badge ${status === 'ACTIVE' ? 'on' : 'off'}">${status === 'ACTIVE' ? 'Active' : 'Archived'}</span>`;

    function actions(item) {
        return `
            <button type="button" class="am-btn" data-action="edit" data-id="${item.id}"><i class="fa-solid fa-pen"></i> Edit</button>
            ${item.status === 'ACTIVE'
                ? `<button type="button" class="am-btn danger" data-action="archive" data-id="${item.id}"><i class="fa-solid fa-box-archive"></i> Archive</button>`
                : `<button type="button" class="am-btn" data-action="restore" data-id="${item.id}"><i class="fa-solid fa-rotate-left"></i> Restore</button>`}`;
    }

    // ---------- Render ----------
    function render() {
        if (state.editing) return renderForm();
        return state.mode === 'sections' ? renderSections() : renderSubjects();
    }

    function renderSections() {
        const { sections, academicYears, yearLevels } = state.data;
        const ay = state.filters.ay ?? '';
        const yl = state.filters.yl ?? '';
        const rows = sections.filter(s =>
            (state.showArchived || s.status === 'ACTIVE') &&
            (!ay || String(s.academic_year_id) === ay) &&
            (!yl || String(s.year_level_id) === yl));

        body.innerHTML = `
            <div class="am-toolbar">
                <select data-filter="ay">${options(academicYears, ay, a => a.name, 'All academic years')}</select>
                <select data-filter="yl">${options(yearLevels, yl, y => y.name, 'All year levels')}</select>
                <label class="am-check"><input type="checkbox" data-filter="archived" ${state.showArchived ? 'checked' : ''}> Show archived</label>
            </div>
            <div class="am-table-wrap">
                <table class="am-table">
                    <thead><tr><th>Section</th><th>Year level</th><th>Academic year</th><th>Status</th><th></th></tr></thead>
                    <tbody>${rows.length ? rows.map(s => `
                        <tr>
                            <td><strong>${esc(s.name)}</strong></td>
                            <td>${esc(s.year_level?.name)}</td>
                            <td>${esc(s.academic_year?.name)}</td>
                            <td>${badge(s.status)}</td>
                            <td class="am-actions">${actions(s)}</td>
                        </tr>`).join('') : '<tr><td colspan="5" class="am-empty">No sections match these filters.</td></tr>'}
                    </tbody>
                </table>
            </div>`;
    }

    function renderSubjects() {
        const { subjects, sections } = state.data;
        const sec = state.filters.sec ?? '';
        const rows = subjects.filter(s =>
            (state.showArchived || s.status === 'ACTIVE') &&
            (!sec || String(s.section_id) === sec));

        body.innerHTML = `
            <div class="am-toolbar">
                <select data-filter="sec">${options(sections, sec, sectionLabel, 'All sections')}</select>
                <label class="am-check"><input type="checkbox" data-filter="archived" ${state.showArchived ? 'checked' : ''}> Show archived</label>
            </div>
            <div class="am-table-wrap">
                <table class="am-table">
                    <thead><tr><th>Code</th><th>Subject</th><th>Section</th><th>Instructor</th><th>Units</th><th>Status</th><th></th></tr></thead>
                    <tbody>${rows.length ? rows.map(s => `
                        <tr>
                            <td><strong>${esc(s.code)}</strong></td>
                            <td>${esc(s.name)}</td>
                            <td>${esc(s.section?.name)}</td>
                            <td>${esc(s.teacher?.full_name || '—')}</td>
                            <td>${esc(s.units)}</td>
                            <td>${badge(s.status)}</td>
                            <td class="am-actions">${actions(s)}</td>
                        </tr>`).join('') : '<tr><td colspan="7" class="am-empty">No subjects match these filters.</td></tr>'}
                    </tbody>
                </table>
            </div>`;
    }

    function renderForm() {
        const item = state.editing;
        if (state.mode === 'sections') {
            body.innerHTML = `
                <form class="am-form" id="amForm">
                    <div class="am-field"><label for="amName">Section name</label>
                        <input id="amName" name="name" maxlength="80" required value="${esc(item.name)}"></div>
                    <div class="am-field"><label>Year level</label>
                        <input value="${esc(item.year_level?.name)}" disabled></div>
                    <div class="am-field"><label>Academic year</label>
                        <input value="${esc(item.academic_year?.name)}" disabled></div>
                    <p class="am-hint">Year level and academic year stay fixed so enrolled students and subjects remain valid. To move a section, archive it and create a new one.</p>
                    <div class="am-form-actions">
                        <button type="button" class="btn-outline" data-action="cancel">Cancel</button>
                        <button type="submit" class="btn-primary">Save changes</button>
                    </div>
                </form>`;
        } else {
            body.innerHTML = `
                <form class="am-form" id="amForm">
                    <div class="am-field"><label for="amCode">Subject code</label>
                        <input id="amCode" name="code" maxlength="40" required value="${esc(item.code)}"></div>
                    <div class="am-field"><label for="amName">Subject name</label>
                        <input id="amName" name="name" maxlength="150" required value="${esc(item.name)}"></div>
                    <div class="am-field"><label for="amTeacher">Instructor</label>
                        <select id="amTeacher" name="teacher_id">${options(state.data.teachers.filter(t => t.status === 'ACTIVE' || t.id === item.teacher_id), item.teacher_id, t => t.full_name, 'No instructor')}</select></div>
                    <div class="am-field"><label for="amUnits">Units</label>
                        <input id="amUnits" name="units" type="number" min="0" max="20" required value="${esc(item.units)}"></div>
                    <div class="am-form-actions">
                        <button type="button" class="btn-outline" data-action="cancel">Cancel</button>
                        <button type="submit" class="btn-primary">Save changes</button>
                    </div>
                </form>`;
        }
        $('amName').focus();
    }

    // ---------- Actions ----------
    const findItem = id => (state.mode === 'sections' ? state.data.sections : state.data.subjects)
        .find(i => String(i.id) === String(id));
    const endpoint = id => `/${state.mode}/${id}`;

    async function run(promise, okText) {
        try {
            await promise;
            state.changed = true;
            state.editing = null;
            say(okText, true);
            await load();
        } catch (error) {
            say(error.message);
        }
    }

    body.addEventListener('click', event => {
        const btn = event.target.closest('[data-action]');
        if (!btn) return;
        const item = btn.dataset.id ? findItem(btn.dataset.id) : null;
        const label = state.mode === 'sections' ? 'section' : 'subject';

        switch (btn.dataset.action) {
            case 'edit':
                say('');
                state.editing = item;
                renderForm();
                break;
            case 'cancel':
                state.editing = null;
                render();
                break;
            case 'archive': {
                const extra = state.mode === 'sections' ? ' Its subjects will also be deactivated.' : '';
                if (!confirm(`Archive ${label} "${item.name}"?${extra} Student and attendance history is kept.`)) return;
                run(window.apiRequest(endpoint(item.id), { method: 'DELETE' }), `Archived ${label} "${item.name}".`);
                break;
            }
            case 'restore':
                run(window.apiRequest(endpoint(item.id), { method: 'PATCH', body: { status: 'ACTIVE' } }), `Restored ${label} "${item.name}".`);
                break;
        }
    });

    body.addEventListener('change', event => {
        const key = event.target.dataset.filter;
        if (!key) return;
        if (key === 'archived') state.showArchived = event.target.checked;
        else state.filters[key] = event.target.value;
        render();
    });

    body.addEventListener('submit', event => {
        event.preventDefault();
        const form = new FormData(event.target);
        const item = state.editing;
        const payload = state.mode === 'sections'
            ? { name: form.get('name').trim() }
            : {
                code: form.get('code').trim(),
                name: form.get('name').trim(),
                teacher_id: form.get('teacher_id') || null,
                units: Number(form.get('units')),
            };
        run(window.apiRequest(endpoint(item.id), { method: 'PATCH', body: payload }), `Saved ${payload.name}.`);
    });

    overlay.addEventListener('click', event => {
        if (event.target === overlay || event.target.closest('.am-close')) close();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && overlay.classList.contains('open')) close();
    });

    // ---------- Header button ----------
    const manageBtn = $('manageBtn');
    const manageText = $('manageBtnText');
    const sectionsView = $('sectionsView');
    if (!manageBtn) return;

    const inSections = () => sectionsView && !sectionsView.classList.contains('hidden');
    const syncLabel = () => { manageText.textContent = inSections() ? 'Manage Sections' : 'Manage Subjects'; };

    manageBtn.addEventListener('click', () => open(inSections() ? 'sections' : 'subjects'));
    if (sectionsView) new MutationObserver(syncLabel).observe(sectionsView, { attributes: true, attributeFilter: ['class'] });
    syncLabel();
})();