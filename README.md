<<<<<<< HEAD
# IoT-Based Student Attendance Monitoring System Using RFID and ESP32

This repository contains the existing HTML/CSS/JavaScript interface connected to a Laravel 12 REST API and MySQL database, plus ESP32 Arduino firmware.

## Main components

- `frontend/` — HTML5, CSS3, JavaScript, Chart.js
- `backend/` — Laravel 12 API, Sanctum token authentication, MySQL migrations, Eloquent models, controllers, seeders, PDF/Excel reports
- `firmware/` — ESP32 + RC522 firmware (`.ino`) and Notepad copy (`.ino.txt`)
- `SETUP_GUIDE_NOTEPAD.txt` — Windows-oriented setup and hardware wiring instructions

## Important behavior

- No hardcoded frontend student records, mock attendance data, simulated RFID scans, or fake dashboard chart values.
- All web data is retrieved through Laravel API endpoints and stored in MySQL.
- RFID UIDs are read from actual physical RC522 cards. The application does not generate or rewrite card UIDs.
- A student must be active, belong to the selected section/year level, and be enrolled in the selected subject.
- One Time In and one Time Out are allowed per student per attendance session. Closing a session stores ABSENT records for eligible students who did not scan; Time Out requires an accepted Time In.
- Rejected, duplicate, unknown-card, registration and device events are logged.
- Attendance corrections require a reason and create an audit log.
- PDF and Excel reports are generated from database records.

## Quick setup

Read `SETUP_GUIDE_NOTEPAD.txt` for the full instructions. The required CSV header template is `student_import_template.csv`.

1. Create MySQL database `rfid_attendance`.
2. In `backend/`, run `composer install`.
3. Copy `.env.example` to `.env`, configure MySQL and admin/device credentials.
4. Run `php artisan key:generate`.
5. Run `php artisan migrate --seed`.
6. Start Laravel using `php artisan serve --host=0.0.0.0 --port=8000`.
7. Start the frontend using VS Code Live Server from `frontend/html/loginPage.html`.
8. Configure the Arduino sketch with the PC's LAN IP, Wi-Fi credentials and the seeded device API key.

## Optional test student

The default seeder does not insert a fake student or RFID UID. To add a clearly identified test student (without an RFID UID), run:

```bash
php artisan db:seed --class=DemoStudentSeeder
```

Register a real card using Student Management > Scan RFID Tag.

## API health check

`GET http://127.0.0.1:8000/api/health`

## Device endpoints

The ESP32 authenticates using `X-DEVICE-KEY`:

- `POST /api/device/heartbeat`
- `GET /api/device/commands`
- `POST /api/device/events`
- `POST /api/device/rfid-registration`
- `POST /api/device/scans`

For local development the firmware uses HTTP over the local network. Use HTTPS with certificate validation for production deployment.
=======
# iot-attendance-tracking
RFID SYSTEM BASE
>>>>>>> b851eea1c5c8409dc7384817cddf4ae37eb3ca47
