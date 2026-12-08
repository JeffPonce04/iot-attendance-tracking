<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json([
        'application' => 'RFID Student Attendance API',
        'status' => 'running',
        'api' => '/api',
    ]);
});

Route::get('/reset-password/{token}', function (Request $request, string $token) {
    $frontend = rtrim(env('FRONTEND_URL', 'http://127.0.0.1:5500/html'), '/');
    $query = http_build_query(['token' => $token, 'email' => $request->query('email')]);
    return redirect($frontend.'/resetPassword.html?'.$query);
})->name('password.reset');
