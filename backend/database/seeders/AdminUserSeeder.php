<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;

class AdminUserSeeder extends Seeder
{
    public function run(): void
    {
        // Local demo account: sign in with School ID "admin" and password "admin123".
        // The login screen converts "admin" into admin@rfid.local.
        User::updateOrCreate(
            ['email' => 'admin@rfid.local'],
            [
                'name' => 'Admin',
                'password' => Hash::make('admin123'),
                'role' => 'ADMIN',
                'is_active' => true,
            ]
        );
        $this->command?->info('Demo account ready: admin / admin123');

        $email = env('RFID_ADMIN_EMAIL', 'admin@rfid.local');
        $existing = User::where('email', $email)->first();

        if ($existing) {
            $this->command?->info("Admin account already exists: {$email}");
            return;
        }

        $password = (string) env('RFID_ADMIN_PASSWORD', '');
        $generated = $password === '';

        if ($generated) {
            $password = Str::password(22, symbols: true);
        }

        if (strlen($password) < 12) {
            throw new RuntimeException('RFID_ADMIN_PASSWORD must be at least 12 characters.');
        }

        User::create([
            'name' => 'System Administrator',
            'email' => $email,
            'password' => Hash::make($password),
            'role' => 'ADMIN',
            'is_active' => true,
        ]);

        $this->command?->newLine();
        $this->command?->info('RFID administrator account created.');
        $this->command?->line('Email: ' . $email);
        if ($generated) {
            $this->command?->warn('Generated one-time password (copy it now): ' . $password);
            $this->command?->warn('Set RFID_ADMIN_PASSWORD in .env if you want to choose your own password before seeding next time.');
        } else {
            $this->command?->info('Password: value supplied by RFID_ADMIN_PASSWORD in .env');
        }
        $this->command?->newLine();
    }
}
