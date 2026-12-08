(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', async () => {
        const currentPath = (window.location.pathname.split('/').pop() || 'dashboard.html').toLowerCase();
        const isLoginPage = currentPath === 'loginpage.html' || currentPath === '';
        const token = window.RFID_AUTH?.token?.();

        if (!isLoginPage && !token) {
            window.location.href = 'loginPage.html';
            return;
        }
        if (isLoginPage && token) {
            window.location.href = 'dashboard.html';
            return;
        }

        const sidebar = document.querySelector('.sidebar');
        const mainContent = document.querySelector('.main-content');
        const toggleBtn = document.getElementById('sidebarToggle');

        if (sidebar && mainContent && localStorage.getItem('sidebar_collapsed') === 'true') {
            sidebar.classList.add('collapsed');
            mainContent.classList.add('collapsed');
        }
        toggleBtn?.addEventListener('click', () => {
            sidebar?.classList.toggle('collapsed');
            mainContent?.classList.toggle('collapsed');
            localStorage.setItem('sidebar_collapsed', sidebar?.classList.contains('collapsed') ? 'true' : 'false');
        });

        document.querySelectorAll('.nav-item, .submenu a').forEach(item => {
            if ((item.getAttribute('href') || '').toLowerCase() === currentPath) {
                item.classList.add('active');
                if (item.parentElement?.classList.contains('submenu')) {
                    const parent = item.closest('.has-submenu');
                    parent?.classList.add('open');
                    parent?.nextElementSibling?.classList.add('open');
                }
            }
        });

        document.querySelectorAll('.has-submenu').forEach(toggle => {
            toggle.addEventListener('click', event => {
                event.preventDefault();
                toggle.classList.toggle('open');
                toggle.nextElementSibling?.classList.toggle('open');
            });
        });

        const user = window.RFID_AUTH?.user?.();
        if (user) {
            document.querySelectorAll('.user-profile').forEach(profile => {
                const avatar = profile.querySelector('.user-avatar');
                const name = profile.querySelector('.user-info h4');
                const role = profile.querySelector('.user-info p');
                if (avatar) avatar.textContent = (user.name || 'U').trim().charAt(0).toUpperCase();
                if (name) name.textContent = user.name || 'User';
                if (role) role.textContent = (user.role || 'User').replaceAll('_', ' ');
            });
        }

        document.querySelectorAll('.nav-item.logout').forEach(button => {
            button.addEventListener('click', async event => {
                event.preventDefault();
                if (!window.confirm('Are you sure you want to log out?')) return;
                try { await window.apiRequest('/auth/logout', { method: 'POST' }); }
                catch (error) { console.warn('Logout request:', error.message); }
                window.RFID_AUTH?.clear?.();
                window.location.href = 'loginPage.html';
            });
        });

        if (!isLoginPage) {
            try {
                const result = await window.apiRequest('/auth/me');
                const authenticatedUser = result.user;
                if (authenticatedUser) {
                    window.RFID_AUTH.save(token, authenticatedUser);
                    document.querySelectorAll('.user-profile').forEach(profile => {
                        const avatar = profile.querySelector('.user-avatar');
                        const name = profile.querySelector('.user-info h4');
                        const role = profile.querySelector('.user-info p');
                        if (avatar) avatar.textContent = (authenticatedUser.name || 'U').trim().charAt(0).toUpperCase();
                        if (name) name.textContent = authenticatedUser.name || 'User';
                        if (role) role.textContent = (authenticatedUser.role || 'User').replaceAll('_', ' ');
                    });
                }
            } catch (error) {
                console.error('Authentication check failed:', error.message);
            }
        }
    });
})();
