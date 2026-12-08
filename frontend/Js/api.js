(function () {
    'use strict';

    const API_BASE = (window.RFID_CONFIG?.API_BASE_URL || 'http://10.121.221.155:8000/api').replace(/\/$/, '');
    const TOKEN_KEY = 'rfid_access_token';
    const USER_KEY = 'rfid_user';

    function getToken() {
        return localStorage.getItem(TOKEN_KEY);
    }

    function clearAuth() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem('occ_logged_in');
    }

    function buildUrl(path) {
        return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
    }

    async function readPayload(response) {
        const type = response.headers.get('content-type') || '';
        if (type.includes('application/json')) return response.json();
        const text = await response.text();
        return text ? { message: text } : {};
    }

    function errorMessage(payload, status) {
        if (payload && typeof payload === 'object') {
            const validation = Object.values(payload.errors || {}).flat().filter(Boolean).join(' ');
            return payload.message || validation || `Request failed (${status}).`;
        }
        return payload || `Request failed (${status}).`;
    }

    async function apiRequest(path, options = {}) {
        const headers = new Headers(options.headers || {});
        headers.set('Accept', 'application/json');

        const token = getToken();
        if (token) headers.set('Authorization', `Bearer ${token}`);

        let body = options.body;
        if (body !== undefined && body !== null && !(body instanceof FormData) && typeof body !== 'string') {
            headers.set('Content-Type', 'application/json');
            body = JSON.stringify(body);
        }

        let response;
        try {
            response = await fetch(buildUrl(path), { ...options, headers, body });
        } catch (error) {
            throw new Error('Cannot reach the Laravel API. Confirm that php artisan serve is running at http://127.0.0.1:8000.');
        }

        const payload = await readPayload(response);
        if (!response.ok) {
            if (response.status === 401 && !location.pathname.toLowerCase().includes('loginpage')) {
                clearAuth();
                location.href = 'loginPage.html';
            }
            throw new Error(errorMessage(payload, response.status));
        }
        return payload;
    }

    async function apiDownload(path, filename) {
        const headers = new Headers({ Accept: '*/*' });
        const token = getToken();
        if (token) headers.set('Authorization', `Bearer ${token}`);

        let response;
        try {
            response = await fetch(buildUrl(path), { headers });
        } catch (error) {
            throw new Error('Cannot reach the Laravel API. Confirm that php artisan serve is running.');
        }
        if (!response.ok) {
            const payload = await readPayload(response);
            throw new Error(errorMessage(payload, response.status));
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
    }

    async function apiUpload(path, formData) {
        return apiRequest(path, { method: 'POST', body: formData });
    }

    window.apiRequest = apiRequest;
    window.apiDownload = apiDownload;
    window.apiUpload = apiUpload;
    window.RFID_AUTH = {
        token: getToken,
        save(token, user) {
            localStorage.setItem(TOKEN_KEY, token);
            localStorage.setItem(USER_KEY, JSON.stringify(user));
            localStorage.setItem('occ_logged_in', 'true');
        },
        clear: clearAuth,
        user() {
            try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
                      catch (_) { return null; }
        }
    };

    const onLoginPage = location.pathname.toLowerCase().includes('loginpage');
    if (!getToken() && !onLoginPage) location.replace('loginPage.html');

    document.addEventListener('click', async (event) => {
        const link = event.target.closest('a.logout');
        if (!link) return;
        event.preventDefault();
        try { await apiRequest('/auth/logout', { method: 'POST' }); } catch (_) {}
        clearAuth();
        location.href = 'loginPage.html';
    });

    document.addEventListener('DOMContentLoaded', () => {
        const user = window.RFID_AUTH.user();
        if (!user) return;
        document.querySelectorAll('.user-info h4').forEach(el => { el.textContent = user.name; });
        document.querySelectorAll('.user-info p').forEach(el => { el.textContent = user.role === 'SUPER_ADMIN' ? 'Super Administrator' : 'Administrator'; });
        document.querySelectorAll('.user-avatar').forEach(el => { el.textContent = (user.name || 'A').charAt(0).toUpperCase(); });
    });
})();