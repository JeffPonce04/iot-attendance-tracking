<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DeviceCommand;

class DeviceCommandController extends Controller
{
    public function show(DeviceCommand $command)
    {
        return response()->json([
            'command' => $command->load('student:id,student_id,full_name'),
        ]);
    }
}
