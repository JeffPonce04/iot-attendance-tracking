/* sidebar.js: ONE shared sidebar for every page.
   Add or remove menu items in the NAV list below. */
(function () {
    const NAV = [
        { href: 'dashboard.html', icon: 'fa-border-all',     label: 'Dashboard' },
        { href: 'students.html',  icon: 'fa-user-graduate',  label: 'Students' },   // goes straight to BSIT
        { href: 'academic.html',  icon: 'fa-sitemap',        label: 'Academic' },
        { href: 'tracking.html',  icon: 'fa-clipboard-user', label: 'Attendance Tracking' }
        // { href: 'records.html',  icon: 'fa-clock-rotate-left', label: 'Attendance Record' },
        // { href: 'settings.html', icon: 'fa-gear',              label: 'Settings' }
    ];

    // which page are we on? (the matching link gets the "active" highlight)
    const current = (location.pathname.split('/').pop() || 'dashboard.html').toLowerCase();

    const links = NAV.map(item => `
        <a href="${item.href}" class="nav-item${item.href === current ? ' active' : ''}">
            <i class="fa-solid ${item.icon}"></i> <span>${item.label}</span>
        </a>`).join('');

    const aside = document.getElementById('appSidebar');
    if (!aside) return;

    aside.innerHTML = `
        <a href="dashboard.html" class="sidebar-brand">
            <img src="../image/occLogo.png" alt="OCC Logo">
            <div class="sidebar-brand-text"><h2>OCC Portal</h2><span>Attendance System</span></div>
        </a>

        <nav class="sidebar-menu">${links}
        </nav>

        <div class="sidebar-bottom">
            <a href="loginPage.html" class="nav-item logout">
                <i class="fa-solid fa-arrow-right-from-bracket"></i> <span>Logout</span>
            </a>
        </div>`;
})();