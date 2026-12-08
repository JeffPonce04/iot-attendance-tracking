<?php

namespace App\Http\Middleware;

use App\Models\Device;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateDevice
{
    public function handle(Request $request, Closure $next): Response
    {
        $plainKey = (string) $request->header('X-DEVICE-KEY', '');
        if ($plainKey === '') {
            return response()->json(['message' => 'Missing device API key.'], 401);
        }

        $hash = hash('sha256', $plainKey);
        $device = Device::query()
            ->where('is_enabled', true)
            ->where('api_key_hash', $hash)
            ->first();

        if (!$device) {
            return response()->json(['message' => 'Invalid or disabled device key.'], 401);
        }

        $request->attributes->set('authenticated_device', $device);

        return $next($request);
    }
}
