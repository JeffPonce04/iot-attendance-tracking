<?php

namespace Database\Seeders;

use App\Models\Device;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class DeviceSeeder extends Seeder
{
    public function run(): void
    {
        $device = Device::where('device_code', 'ESP32-ENTRY-01')->first();
        if ($device) {
            $this->command?->info('Seed device ESP32-ENTRY-01 already exists. Existing API key was not changed.');
            return;
        }

        $key = (string) env('RFID_DEVICE_API_KEY', '');
        $generated = $key === '';
        if ($generated) {
            $key = Str::random(56);
        }
        if (strlen($key) < 32) {
            throw new \RuntimeException('RFID_DEVICE_API_KEY must be at least 32 characters.');
        }

        Device::create([
            'device_code' => 'ESP32-ENTRY-01',
            'name' => 'Main Entrance ESP32',
            'location' => 'Main Entrance',
            'api_key_hash' => hash('sha256', $key),
            'status' => 'OFFLINE',
            'is_enabled' => true,
        ]);

        $this->command?->newLine();
        $this->command?->info('ESP32 device seeded.');
        $this->command?->line('Device code: ESP32-ENTRY-01');
        if ($generated) {
            $this->command?->warn('Generated one-time device API key (copy it into the Arduino sketch now): '.$key);
        } else {
            $this->command?->info('Device API key is the value supplied by RFID_DEVICE_API_KEY in .env.');
        }
        $this->command?->newLine();
    }
}
