<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Device;
use App\Models\DeviceEvent;
use App\Models\ScanLog;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class DeviceController extends Controller
{
    public function index()
    {
        $devices = Device::query()
            ->with(['sessions' => fn($q) => $q->where('status', 'ACTIVE')
                ->with(['subject:id,code,name', 'section:id,name'])
                ->latest('activated_at')])
            ->orderBy('name')->get()->map(function (Device $device) {
                $device->is_online = $device->last_seen_at && $device->last_seen_at->greaterThan(now()->subSeconds(30));
                $device->status = $device->is_online ? 'ONLINE' : 'OFFLINE';
                $device->seconds_since_seen = $device->last_seen_at
                    ? (int) abs(now()->diffInSeconds($device->last_seen_at))
                    : null;

                $active = $device->sessions->first();
                $device->active_session = $active ? [
                    'id' => $active->id,
                    'subject' => $active->subject?->name,
                    'section' => $active->section?->name,
                    'attendance_type' => $active->attendance_type,
                    'start_time' => substr((string) $active->start_time, 0, 5),
                    'end_time' => substr((string) $active->end_time, 0, 5),
                ] : null;
                $device->unsetRelation('sessions');
                return $device;
            });

        return response()->json(['devices' => $devices, 'server_time' => now()->toIso8601String()]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'device_code' => ['required', 'string', 'max:60', 'unique:devices,device_code'],
            'name' => ['required', 'string', 'max:120'],
            'location' => ['nullable', 'string', 'max:150'],
        ]);

        $plainKey = (string) ($request->input('api_key') ?: Str::random(56));
        if (strlen($plainKey) < 32) {
            return response()->json(['message' => 'Device API key must contain at least 32 characters.'], 422);
        }

        $device = Device::create($data + [
            'api_key_hash' => hash('sha256', $plainKey),
            'status' => 'OFFLINE',
            'is_enabled' => true,
        ]);

        return response()->json([
            'message' => 'Device registered. Copy the API key now; it will not be shown again.',
            'device' => $device,
            'api_key' => $plainKey,
        ], 201);
    }

    public function update(Request $request, Device $device)
    {
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'location' => ['nullable', 'string', 'max:150'],
            'is_enabled' => ['sometimes', 'boolean'],
        ]);
        $device->update($data);
        return response()->json(['device' => $device->fresh()]);
    }

    public function events(Request $request, Device $device)
    {
        $events = ScanLog::with(['student:id,student_id,full_name', 'session:id,session_date,attendance_type'])
            ->where('device_id', $device->id)
            ->latest('scanned_at')
            ->paginate(100);

        return response()->json($events);
    }


    public function systemEvents(Request $request, Device $device)
    {
        return response()->json([
            'events' => DeviceEvent::where('device_id', $device->id)->latest('occurred_at')->limit(100)->get(),
        ]);
    }

    public function rotateKey(Request $request, Device $device)
    {
        $plainKey = Str::random(56);
        $device->update(['api_key_hash' => hash('sha256', $plainKey)]);
        return response()->json([
            'message' => 'New device key generated. Update the firmware before the old key is discarded.',
            'api_key' => $plainKey,
        ]);
    }
}
