<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\RfidCard;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RfidCardController extends Controller
{
    public function updateStatus(Request $request, RfidCard $card)
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(['INACTIVE', 'LOST'])],
            'reason' => ['required', 'string', 'max:500'],
        ]);

        $before = $card->only(['uid', 'status', 'student_id']);
        $card->update(['status' => $data['status'], 'deactivated_at' => now()]);
        AuditLog::create([
            'user_id' => $request->user()->id,
            'auditable_type' => RfidCard::class,
            'auditable_id' => $card->id,
            'action' => 'RFID_CARD_'.$data['status'],
            'before_data' => $before,
            'after_data' => $card->only(['uid', 'status', 'student_id']),
            'reason' => $data['reason'],
            'ip_address' => $request->ip(),
        ]);

        return response()->json(['message' => 'RFID card status updated.', 'card' => $card->fresh()]);
    }
}
