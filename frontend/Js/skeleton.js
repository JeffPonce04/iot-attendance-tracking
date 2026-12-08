/* =========================================
   SKELETON LOADING + CACHE – Students page
   Load AFTER api.js and BEFORE students.js.
   - Skeleton shows only the FIRST time each list loads.
   - After that, list data comes from memory: no skeleton, no reloading.
   - Any save/update/delete (POST, PUT, PATCH, DELETE) clears the cache,
     so the next view fetches fresh data once.
   - Refreshing the browser (F5) starts clean.
   No changes to students.js are required.
   ========================================= */
(function () {
    'use strict';

    const original = window.apiRequest;
    if (typeof original !== 'function') return;

    const MIN_MS = 600;            // first-load skeleton stays visible at least this long
    const RESTORE_AFTER_MS = 1500; // if nothing rendered, put old content back

    const cache = new Map();       // path -> response data
    const loaded = new Set();      // list ids that already finished their first load

    const line = (width, extra = '') =>
        `<span class="sk-line ${extra}" style="width:${width}"></span>`;

    function card() {
        return `
            <div class="sk-card">
                <div class="sk-card-top">
                    ${line('44px', 'sk-box')}
                    <div>${line('45%', 'sk-lg')}${line('70%')}</div>
                </div>
                ${line('55%')}
            </div>`;
    }

    function cards(count) {
        return `<div class="sk-grid">${Array.from({ length: count }, card).join('')}</div>`;
    }

    function groupedSections(groups = 3) {
        let html = '';
        for (let g = 0; g < groups; g++) {
            html += `<div class="sk-group">${line('170px', 'sk-lg sk-heading')}${cards(g === 0 ? 2 : 1)}</div>`;
        }
        return html;
    }

    function rows(cols, count) {
        const widths = ['70%', '85%', '50%', '65%', '40%', '45%', '55%', '60%', '50%'];
        let html = '';
        for (let r = 0; r < count; r++) {
            html += '<tr class="sk-row">';
            for (let c = 0; c < cols; c++) {
                const isStatus = c === cols - 2 || (cols === 5 && c === 4);
                html += `<td>${line(widths[(c + r) % widths.length], isStatus ? 'sk-pill' : '')}</td>`;
            }
            html += '</tr>';
        }
        return html;
    }

    const targets = [
        { test: p => /^\/students(\?|$)/.test(p),               id: 'studentsTableBody', html: () => rows(9, 6) },
        { test: p => /^\/attendance-records(\?|$)/.test(p),     id: 'logsTableBody',     html: () => rows(5, 6) },
        { test: p => /^\/academic-data\?.*section_id=/.test(p), id: 'subjectsList',      html: () => cards(4) },
        { test: p => /^\/academic-data(\?|$)/.test(p),          id: 'sectionsList',      html: () => groupedSections() },
    ];

    const hasSkeleton = el => !!el.querySelector('.sk-line');
    const copy = data => (typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data)));

    // ---- Instant skeleton on page open ----
    const sectionsList = document.getElementById('sectionsList');
    if (sectionsList && !sectionsList.children.length) {
        sectionsList.innerHTML = groupedSections();
        sectionsList.setAttribute('aria-busy', 'true');
        setTimeout(() => {
            if (!sectionsList.dataset.skeleton && hasSkeleton(sectionsList)) {
                sectionsList.innerHTML = '';
                sectionsList.removeAttribute('aria-busy');
            }
        }, 8000);
    }

    window.apiRequest = function (path, options = {}) {
        const method = String(options.method || 'GET').toUpperCase();
        const cleanPath = String(path).startsWith('/') ? String(path) : `/${path}`;

        // Saves, updates, deletes: run normally, then clear the cache.
        if (method !== 'GET') {
            const request = original.call(this, path, options);
            request.then(() => cache.clear(), () => {});
            return request;
        }

        const target = targets.find(t => t.test(cleanPath));
        if (!target) return original.call(this, path, options);

        // Already loaded once: answer from memory instantly.
        if (cache.has(cleanPath)) {
            return Promise.resolve(copy(cache.get(cleanPath)));
        }

        const el = document.getElementById(target.id);
        let finish = null;
        const firstLoad = !loaded.has(target.id);

        if (firstLoad && el && el.offsetParent !== null && !el.dataset.skeleton) {
            const previous = hasSkeleton(el) ? '' : el.innerHTML;
            const token = `${Date.now()}-${Math.random()}`;
            if (!hasSkeleton(el)) el.innerHTML = target.html();
            el.dataset.skeleton = token;
            el.setAttribute('aria-busy', 'true');

            finish = () => {
                setTimeout(() => {
                    if (el.dataset.skeleton !== token) return;
                    if (hasSkeleton(el)) el.innerHTML = previous;
                    delete el.dataset.skeleton;
                    el.removeAttribute('aria-busy');
                }, RESTORE_AFTER_MS);
            };
        }

        const request = original.call(this, path, options).then(data => {
            cache.set(cleanPath, copy(data));
            loaded.add(target.id);
            return data;
        });

        if (!finish) return request;

        const started = performance.now();
        const wait = () => new Promise(resolve =>
            setTimeout(resolve, Math.max(0, MIN_MS - (performance.now() - started))));
        const delayed = request.then(
            data => wait().then(() => data),
            error => wait().then(() => { throw error; })
        );
        delayed.then(finish, finish);
        return delayed;
    };
})();