/* =========================================
   DEVICES – ESP32 connection monitor
   Uses: GET /devices, POST /devices, PATCH /devices/{id},
         POST /devices/{id}/rotate-key,
         GET /devices/{id}/system-events, GET /devices/{id}/events
   ========================================= */
(function () {
    'use strict';

    const REFRESH_MS = 5000;
    const $ = id => document.getElementById(id);
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    let devices = [];
    let selectedId = null;
    let tab = 'system';
    let lastUpdated = null;
    let busy = false;

    // ---------- Helpers ----------
    function ago(sec) {
        if (sec == null) return 'Never';
        if (sec < 5) return 'Just now';
        if (sec < 60) return `${sec} sec ago`;
        const m = Math.floor(sec / 60);
        if (m < 60) return `${m} min ago`;
        const h = Math.floor(m / 60);
        if (h < 24) return `${h} hr ago`;
        return `${Math.floor(h / 24)} day(s) ago`;
    }

    function stateOf(d) {
        if (!d.is_enabled) return { key: 'disabled', label: 'Disabled' };
        if (d.is_online) return { key: 'online', label: 'Connected' };
        if (d.last_seen_at) return { key: 'offline', label: 'Offline' };
        return { key: 'waiting', label: 'Never connected' };
    }

    const fmtTime = iso => iso
        ? new Date(iso).toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
        : '';

    // ---------- Load & render ----------
    async function load() {
        if (busy) return;
        busy = true;
        try {
            const res = await apiRequest('/devices');
            devices = res.devices || [];
            lastUpdated = Date.now();
            $('dvError').hidden = true;
            render();
            if (selectedId) loadActivity();
        } catch (error) {
            $('dvError').hidden = false;
            $('dvError').textContent = `Could not load devices: ${error.message}`;
        } finally {
            busy = false;
            $('dvGrid').removeAttribute('aria-busy');
        }
    }

    function render() {
        const counts = { online: 0, offline: 0, disabled: 0 };
        devices.forEach(d => {
            const s = stateOf(d).key;
            counts[s === 'waiting' ? 'offline' : s]++;
        });
        $('dvCountOnline').textContent = counts.online;
        $('dvCountOffline').textContent = counts.offline;
        $('dvCountDisabled').textContent = counts.disabled;

        if (!devices.length) {
            $('dvGrid').innerHTML = `
                <div class="dv-empty">
                    <i class="fa-solid fa-microchip"></i>
                    <p>No devices yet. Add your ESP32 to get its API key.</p>
                </div>`;
            return;
        }

        $('dvGrid').innerHTML = devices.map(d => {
            const s = stateOf(d);
            const session = d.active_session;
            return `
                <article class="dv-card s-${s.key} ${String(d.id) === String(selectedId) ? 'selected' : ''}" data-id="${d.id}">
                    <div class="dv-card-top">
                        <span class="dv-badge s-${s.key}"><span class="dv-dot s-${s.key}"></span>${s.label}</span>
                        <span class="dv-seen">Last seen ${esc(ago(d.seconds_since_seen))}</span>
                    </div>
                    <h3>${esc(d.name)}</h3>
                    <p class="dv-code">${esc(d.device_code)}${d.location ? ` – ${esc(d.location)}` : ''}</p>
                    <dl class="dv-facts">
                        <div><dt>IP address</dt><dd>${esc(d.ip_address || '—')}</dd></div>
                        <div><dt>Firmware</dt><dd>${esc(d.firmware_version || '—')}</dd></div>
                        <div class="dv-wide"><dt>Running session</dt><dd>${session
                            ? `${esc(session.subject)} (${esc(session.section)}), ${session.attendance_type === 'TIME_OUT' ? 'Time Out' : 'Time In'} ${esc(session.start_time)}–${esc(session.end_time)}`
                            : 'None'}</dd></div>
                    </dl>
                    <div class="dv-actions">
                        <button type="button" class="dv-btn" data-act="activity"><i class="fa-solid fa-list"></i> Activity</button>
                        <button type="button" class="dv-btn" data-act="toggle">${d.is_enabled ? '<i class="fa-solid fa-power-off"></i> Disable' : '<i class="fa-solid fa-power-off"></i> Enable'}</button>
                        <button type="button" class="dv-btn" data-act="rotate"><i class="fa-solid fa-key"></i> New key</button>
                    </div>
                </article>`;
        }).join('');
    }

    function tickUpdated() {
        if (!lastUpdated) return;
        const sec = Math.round((Date.now() - lastUpdated) / 1000);
        $('dvUpdated').textContent = `Updated ${sec < 2 ? 'just now' : `${sec}s ago`}`;
    }

    // ---------- Activity ----------
    async function loadActivity() {
        const device = devices.find(d => String(d.id) === String(selectedId));
        if (!device) return;
        $('dvActivity').hidden = false;
        $('dvActivityTitle').textContent = `Activity – ${device.name}`;
        const list = $('dvActivityList');

        try {
            if (tab === 'system') {
                const res = await apiRequest(`/devices/${device.id}/system-events`);
                const events = res.events || [];
                list.innerHTML = events.length ? `<ul class="dv-log">${events.map(e => `
                    <li class="sev-${esc(String(e.severity).toLowerCase())}">
                        <span class="dv-log-time">${esc(fmtTime(e.occurred_at))}</span>
                        <span class="dv-log-type">${esc(e.event_type)}</span>
                        <span class="dv-log-msg">${esc(e.message)}</span>
                    </li>`).join('')}</ul>`
                    : '<p class="dv-muted">No connection events reported by this device yet.</p>';
            } else {
                const res = await apiRequest(`/devices/${device.id}/events`);
                const scans = res.data || [];
                list.innerHTML = scans.length ? `<ul class="dv-log">${scans.map(s => `
                    <li class="res-${esc(String(s.result).toLowerCase())}">
                        <span class="dv-log-time">${esc(fmtTime(s.scanned_at))}</span>
                        <span class="dv-log-type">${esc(s.result)}</span>
                        <span class="dv-log-msg">${esc(s.student?.full_name || `Card ${s.uid || 'unknown'}`)}${s.reason ? ` – ${esc(s.reason)}` : ''}</span>
                    </li>`).join('')}</ul>`
                    : '<p class="dv-muted">No cards have been scanned on this device yet.</p>';
            }
        } catch (error) {
            list.innerHTML = `<p class="dv-muted">Could not load activity: ${esc(error.message)}</p>`;
        }
    }

    // ---------- Card actions ----------
    $('dvGrid').addEventListener('click', async event => {
        const btn = event.target.closest('[data-act]');
        const card = event.target.closest('.dv-card');
        if (!btn || !card) return;
        const device = devices.find(d => String(d.id) === card.dataset.id);
        if (!device) return;

        if (btn.dataset.act === 'activity') {
            selectedId = device.id;
            render();
            loadActivity();
            $('dvActivity').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        if (btn.dataset.act === 'toggle') {
            const enabling = !device.is_enabled;
            if (!enabling && !confirm(`Disable "${device.name}"? It can no longer be used for new attendance sessions.`)) return;
            btn.disabled = true;
            try {
                await apiRequest(`/devices/${device.id}`, { method: 'PATCH', body: { is_enabled: enabling } });
                await load();
            } catch (error) {
                alert(error.message);
                btn.disabled = false;
            }
        }

        if (btn.dataset.act === 'rotate') {
            if (!confirm(`Create a new API key for "${device.name}"? The ESP32 stops connecting until you put the new key in its firmware.`)) return;
            try {
                const res = await apiRequest(`/devices/${device.id}/rotate-key`, { method: 'POST' });
                openModal('key', res.api_key, `New API key for ${device.name}`);
            } catch (error) {
                alert(error.message);
            }
        }
    });

    document.querySelector('.dv-tabs').addEventListener('click', event => {
        const btn = event.target.closest('[data-tab]');
        if (!btn) return;
        tab = btn.dataset.tab;
        document.querySelectorAll('.dv-tabs button').forEach(b => b.classList.toggle('active', b === btn));
        loadActivity();
    });

    // ---------- Modal ----------
    const modal = $('dvModal');

    function openModal(mode, key, title) {
        $('dvModalTitle').textContent = title || 'Add device';
        $('dvForm').hidden = mode !== 'form';
        $('dvKey').hidden = mode !== 'key';
        $('dvFormMsg').textContent = '';
        if (mode === 'form') $('dvForm').reset();
        if (mode === 'key') $('dvKeyValue').textContent = key;
        modal.classList.add('open');
        (mode === 'form' ? $('dvForm').elements.device_code : $('dvCopyBtn')).focus();
    }

    function closeModal() {
        modal.classList.remove('open');
        $('dvKeyValue').textContent = '';
    }

    $('dvAddBtn').addEventListener('click', () => openModal('form'));
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && modal.classList.contains('open')) closeModal(); });

    $('dvForm').addEventListener('submit', async event => {
        event.preventDefault();
        const f = event.target.elements;
        const submit = event.target.querySelector('[type="submit"]');
        submit.disabled = true;
        try {
            const res = await apiRequest('/devices', {
                method: 'POST',
                body: { device_code: f.device_code.value.trim(), name: f.name.value.trim(), location: f.location.value.trim() || null },
            });
            openModal('key', res.api_key, `${res.device?.name || 'Device'} added`);
            load();
        } catch (error) {
            $('dvFormMsg').textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    });

    $('dvCopyBtn').addEventListener('click', async () => {
        const key = $('dvKeyValue').textContent;
        try {
            await navigator.clipboard.writeText(key);
        } catch (_) {
            const range = document.createRange();
            range.selectNodeContents($('dvKeyValue'));
            getSelection().removeAllRanges();
            getSelection().addRange(range);
            document.execCommand('copy');
        }
        $('dvCopyBtn').innerHTML = '<i class="fa-solid fa-check"></i> Copied';
        setTimeout(() => { $('dvCopyBtn').innerHTML = '<i class="fa-regular fa-copy"></i> Copy'; }, 2000);
    });

    // ---------- Start ----------
    load();
    setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    setInterval(tickUpdated, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
})();