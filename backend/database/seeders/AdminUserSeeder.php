<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class AdminUserSeeder extends Seeder
{
    public function run(): void
    {
        User::updateOrCreate(
            ['email' => 'admin@gmail.com'],
            [
                'name' => 'Admin',
                'password' => Hash::make('admin123'),
                'role' => 'ADMIN',
                'is_active' => true,
            ]
        );

        $this->command?->info('Admin account created successfully!');
        $this->command?->info('Email: admin@gmail.com');
        $this->command?->info('Password: admin123');
    }
}
