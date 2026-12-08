<?php

use App\Http\Controllers\Api\AcademicController;
use App\Http\Controllers\Api\AttendanceRecordController;
use App\Http\Controllers\Api\AttendanceSessionController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DeviceApiController;
use App\Http\Controllers\Api\DeviceController;
use App\Http\Controllers\Api\DeviceCommandController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\RfidCardController;
use App\Http\Controllers\Api\StudentController;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn() => response()->json([
    'ok' => true,
    'service' => 'RFID Attendance API',
    'server_time' => now()->toIso8601String(),
]));
Route::post('/auth/login', [AuthController::class, 'login']);
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1');
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:5,1');

Route::prefix('device')->middleware('device.auth')->group(function () {
    Route::post('/heartbeat', [DeviceApiController::class, 'heartbeat']);
    Route::post('/events', [DeviceApiController::class, 'event']);
    Route::get('/commands', [DeviceApiController::class, 'commands']);
    Route::post('/rfid-registration', [DeviceApiController::class, 'registerRfid']);
    Route::post('/scans', [DeviceApiController::class, 'scan']);
    Route::post('/error', [\App\Http\Controllers\DeviceErrorController::class, 'store']);
    Route::get('/error', [\App\Http\Controllers\DeviceErrorController::class, 'show']);
});

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/devices/{device}/rfid-capture', [DeviceCommandController::class, 'capture']);
    Route::get('/device-commands/{command}', [DeviceCommandController::class, 'show']);
    Route::post('/device-commands/{command}/cancel', [DeviceCommandController::class, 'cancel']);
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::patch('/auth/profile', [AuthController::class, 'updateProfile']);

    Route::get('/academic-data', [AcademicController::class, 'data']);

    Route::post('/academic-years', [AcademicController::class, 'storeAcademicYear']);
    Route::put('/academic-years/{academicYear}', [AcademicController::class, 'updateAcademicYear']);
    Route::patch('/academic-years/{academicYear}', [AcademicController::class, 'updateAcademicYear']);
    Route::delete('/academic-years/{academicYear}', [AcademicController::class, 'archiveAcademicYear']);

    Route::post('/year-levels', [AcademicController::class, 'storeYearLevel']);
    Route::put('/year-levels/{yearLevel}', [AcademicController::class, 'updateYearLevel']);
    Route::patch('/year-levels/{yearLevel}', [AcademicController::class, 'updateYearLevel']);
    Route::delete('/year-levels/{yearLevel}', [AcademicController::class, 'archiveYearLevel']);

    Route::post('/sections', [AcademicController::class, 'storeSection']);
    Route::put('/sections/{section}', [AcademicController::class, 'updateSection']);
    Route::patch('/sections/{section}', [AcademicController::class, 'updateSection']);
    Route::delete('/sections/{section}', [AcademicController::class, 'archiveSection']);

    Route::post('/subjects', [AcademicController::class, 'storeSubject']);
    Route::put('/subjects/{subject}', [AcademicController::class, 'updateSubject']);
    Route::patch('/subjects/{subject}', [AcademicController::class, 'updateSubject']);
    Route::delete('/subjects/{subject}', [AcademicController::class, 'archiveSubject']);

    Route::post('/teachers', [AcademicController::class, 'storeTeacher']);
    Route::put('/teachers/{teacher}', [AcademicController::class, 'updateTeacher']);
    Route::patch('/teachers/{teacher}', [AcademicController::class, 'updateTeacher']);
    Route::delete('/teachers/{teacher}', [AcademicController::class, 'archiveTeacher']);

    Route::get('/students', [StudentController::class, 'index']);
    Route::post('/students', [StudentController::class, 'store']);
    Route::post('/students/import', [StudentController::class, 'import']);
    Route::get('/students/{student}', [StudentController::class, 'show']);
    Route::put('/students/{student}', [StudentController::class, 'update']);
    Route::patch('/students/{student}', [StudentController::class, 'update']);
    Route::delete('/students/{student}', [StudentController::class, 'archive']);
    Route::post('/students/{student}/rfid-registration', [StudentController::class, 'startRfidRegistration']);
    Route::post('/students/{student}/photo', [StudentController::class, 'uploadPhoto']);
    Route::get('/device-commands/{command}', [DeviceCommandController::class, 'show']);
    Route::post('/device-commands/{command}/cancel', [DeviceCommandController::class, 'cancel']);
    Route::patch('/rfid-cards/{card}/status', [RfidCardController::class, 'updateStatus']);

    Route::get('/devices', [DeviceController::class, 'index']);
    Route::post('/devices', [DeviceController::class, 'store']);
    Route::patch('/devices/{device}', [DeviceController::class, 'update']);
    Route::post('/devices/{device}/rotate-key', [DeviceController::class, 'rotateKey']);
    Route::get('/devices/{device}/events', [DeviceController::class, 'events']);
    Route::get('/devices/{device}/system-events', [DeviceController::class, 'systemEvents']);

    Route::get('/attendance-sessions', [AttendanceSessionController::class, 'index']);
    Route::post('/attendance-sessions', [AttendanceSessionController::class, 'store']);
    Route::get('/attendance-sessions/{session}', [AttendanceSessionController::class, 'show']);
    Route::get('/attendance-sessions/{session}/summary', [AttendanceSessionController::class, 'summary']);
    Route::post('/attendance-sessions/{session}/activate', [AttendanceSessionController::class, 'activate']);
    Route::post('/attendance-sessions/{session}/close', [AttendanceSessionController::class, 'close']);

    Route::get('/attendance-records', [AttendanceRecordController::class, 'index']);
    Route::patch('/attendance-records/{record}', [AttendanceRecordController::class, 'correct']);

    Route::get('/dashboard', [DashboardController::class, 'index']);
    Route::get('/reports/attendance.xlsx', [ReportController::class, 'excel']);
    Route::get('/reports/attendance.pdf', [ReportController::class, 'pdf']);

    Route::post('/attendance-sessions/{session}/excuse', [AttendanceSessionController::class, 'excuse']);
    Route::post('/attendance-sessions/{session}/unexcuse', [AttendanceSessionController::class, 'unexcuse']);
    Route::post('/attendance-sessions/{session}/remove-scan', [AttendanceSessionController::class, 'removeScan']);

    Route::get('/devices/{device}/error', [\App\Http\Controllers\DeviceErrorController::class, 'status']);
    Route::post('/devices/{device}/clear-error', [\App\Http\Controllers\DeviceErrorController::class, 'clear']);
});
