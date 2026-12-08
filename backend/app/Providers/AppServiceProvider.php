<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        \Illuminate\Auth\Notifications\ResetPassword::createUrlUsing(fn($user, string $token) =>
        rtrim(env('FRONTEND_URL', 'http://127.0.0.1:5500'), '/') . '/pages/resetPassword.html?token=' . $token . '&email=' . urlencode($user->email));
    }
}
