<?php

namespace App\Http\Controllers;

use App\Models\Device;
use Illuminate\Http\Request;

class DeviceErrorController extends Controller
{
    // ESP32 reports an error and the red LED stays on.
    public function store(Request $request)
    {
        $data = $request->validate(['message' => ['required', 'string', 'max:255']]);
        $this->device($request)->forceFill([
            'pending_error'    => $data['message'],
            'pending_error_at' => now(),
        ])->save();

        return response()->json(['pending' => true]);
    }

    // ESP32 checks whether the error was cleared from the website.
    public function show(Request $request)
    {
        return response()->json(['pending' => $this->device($request)->pending_error !== null]);
    }

    // Website checks the selected device's pending error.
    public function status(Device $device)
    {
        return response()->json([
            'pending_error'    => $device->pending_error,
            'pending_error_at' => $device->pending_error_at ? (string) $device->pending_error_at : null,
        ]);
    }

    // Website "Try Again" clears the error.
    public function clear(Device $device)
    {
        $device->forceFill(['pending_error' => null, 'pending_error_at' => null])->save();

        return response()->json(['message' => 'Device error cleared.']);
    }

    private function device(Request $request): Device
    {
        // Use the same line your heartbeat/scan controller uses to get the authenticated device.
        return $request->attributes->get('device')
            ?? $request->user()
            ?? Device::where('device_code', $request->header('X-Device-Code'))->firstOrFail();
    }
}
