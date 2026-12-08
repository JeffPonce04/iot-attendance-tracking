/*
 * RFID Attendance API configuration.
 * Keep the Laravel API on port 8000 while the original frontend is opened
 * with VS Code Live Server (usually port 5500).
 * For deployment, replace this value with the HTTPS API URL.
 */
window.RFID_CONFIG = {
    API_BASE_URL: 'http://127.0.0.1:8000/api'
};
