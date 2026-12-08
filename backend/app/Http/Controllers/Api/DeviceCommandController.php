<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Device;
use App\Models\DeviceCommand;
use Carbon\Carbon;

class DeviceCommandController extends Controller
{
    // Put the ESP32 in "tap a card" mode without a student (Enroll New Student modal).
    public function capture(Device $device)
    {
        DeviceCommand::where('device_id', $device->id)
            ->where('command_type', 'REGISTER_RFID')
            ->whereIn('status', ['PENDING', 'DELIVERED'])
            ->update(['status' => 'CANCELLED', 'completed_at' => now()]);

        $command = DeviceCommand::create([
            'device_id'    => $device->id,
            'student_id'   => null,
            'command_type' => 'REGISTER_RFID',
            'status'       => 'PENDING',
            'expires_at'   => now()->addMinutes(2),
        ]);

        return response()->json(['command' => $this->present($command)], 201);
    }

    public function show(DeviceCommand $command)
    {
        return response()->json(['command' => $this->present($command)]);
    }

    public function cancel(DeviceCommand $command)
    {
        if (in_array($command->status, ['PENDING', 'DELIVERED'], true)) {
            $command->update(['status' => 'CANCELLED', 'completed_at' => now()]);
        }
        return response()->json(['command' => $this->present($command->fresh())]);
    }

    private function present(DeviceCommand $command): array
    {
        if (
            in_array($command->status, ['PENDING', 'DELIVERED'], true)
            && $command->expires_at && $command->expires_at->isPast()
        ) {
            $command->update(['status' => 'EXPIRED']);
        }

        $command->loadMissing('student:id,student_id,full_name');
        $device = Device::find($command->device_id);
        $lastSeen = $device?->last_seen_at ? Carbon::parse($device->last_seen_at) : null;

        return [
            'id'            => $command->id,
            'type'          => $command->command_type,
            'status'        => $command->status,
            'result'        => $command->result,
            'expires_at'    => $command->expires_at?->toIso8601String(),
            'student_name'  => $command->student?->full_name,
            'device_id'     => $device?->id,
            'device_name'   => $device?->name,
            'device_online' => $lastSeen !== null && $lastSeen->gt(now()->subSeconds(30)),
        ];
    }
}
