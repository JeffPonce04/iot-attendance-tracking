<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\Device;
use App\Models\DeviceCommand;
use App\Models\DeviceEvent;
use App\Models\RfidCard;
use App\Models\ScanLog;
use App\Models\Student;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class DeviceApiController extends Controller
{
    private function device(Request $request): Device
    {
        return $request->attributes->get('authenticated_device');
    }

    public function heartbeat(Request $request)
    {
        $data = $request->validate([
            'firmware_version' => ['nullable', 'string', 'max:40'],
            'ip_address' => ['nullable', 'ip'],
        ]);
        $device = $this->device($request);
        $device->update($data + ['status' => 'ONLINE', 'last_seen_at' => now()]);

        return response()->json(['ok' => true, 'server_time' => now()->toIso8601String()]);
    }


    public function event(Request $request)
    {
        $data = $request->validate([
            'event_type' => ['required', 'string', 'max:60'],
            'severity' => ['nullable', Rule::in(['INFO', 'WARNING', 'ERROR'])],
            'message' => ['required', 'string', 'max:500'],
            'metadata' => ['nullable', 'array'],
        ]);
        $device = $this->device($request);
        $device->update(['last_seen_at' => now(), 'status' => 'ONLINE']);
        $event = DeviceEvent::create([
            'device_id' => $device->id,
            'event_type' => $data['event_type'],
            'severity' => $data['severity'] ?? 'INFO',
            'message' => $data['message'],
            'metadata' => $data['metadata'] ?? null,
            'occurred_at' => now(),
        ]);
        return response()->json(['ok' => true, 'event_id' => $event->id], 201);
    }

    public function commands(Request $request)
    {
        $device = $this->device($request);
        $device->update([
            'status' => 'ONLINE',
            'last_seen_at' => now(),
            'ip_address' => $request->ip(),
        ]);

        DeviceCommand::where('device_id', $device->id)
            ->whereIn('status', ['PENDING', 'DELIVERED'])
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->update(['status' => 'EXPIRED']);

        $command = DeviceCommand::with('student:id,student_id,full_name')
            ->where('device_id', $device->id)
            ->whereIn('status', ['PENDING', 'DELIVERED'])
            ->where(fn($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->oldest()
            ->first();

        if ($command && $command->status === 'PENDING') {
            $command->update(['status' => 'DELIVERED', 'delivered_at' => now()]);
        }

        $session = AttendanceSession::with(['section:id,name', 'subject:id,code,name', 'yearLevel:id,name'])
            ->where('device_id', $device->id)
            ->where('status', 'ACTIVE')
            ->latest('activated_at')
            ->first();

        return response()->json([
            'device' => ['id' => $device->id, 'device_code' => $device->device_code, 'name' => $device->name],
            'active_session' => $session ? [
                'id' => $session->id,
                'attendance_type' => $session->attendance_type,
                'session_date' => $session->session_date->toDateString(),
                'start_time' => substr((string) $session->start_time, 0, 5),
                'end_time' => substr((string) $session->end_time, 0, 5),
                'grace_period_minutes' => $session->grace_period_minutes,
                'subject' => $session->subject?->name,
                'section' => $session->section?->name,
                'year_level' => $session->yearLevel?->name,
            ] : null,
            'command' => $command ? [
                'id' => $command->id,
                'type' => $command->command_type,
                'student_id' => $command->student_id,
                'student_number' => $command->student?->student_id,
                'student_name' => $command->student?->full_name,
                'expires_at' => $command->expires_at?->toIso8601String(),
            ] : null,
            'server_time' => now()->toIso8601String(),
        ]);
    }

    public function registerRfid(Request $request)
    {
        $data = $request->validate([
            'command_id' => ['required', 'integer'],
            'uid' => ['required', 'string', 'max:32'],
        ]);
        $device = $this->device($request);
        $uid = strtoupper(preg_replace('/[^A-F0-9]/i', '', $data['uid']));

        if ($uid === '' || strlen($uid) < 4 || strlen($uid) > 20) {
            return response()->json(['accepted' => false, 'message' => 'Invalid RFID UID format.'], 422);
        }

        $command = DeviceCommand::with('student')
            ->whereKey($data['command_id'])
            ->where('device_id', $device->id)
            ->where('command_type', 'REGISTER_RFID')
            ->whereIn('status', ['PENDING', 'DELIVERED'])
            ->first();

        if (!$command || ($command->expires_at && $command->expires_at->isPast())) {
            return response()->json(['accepted' => false, 'message' => 'RFID registration request expired. Start registration again.'], 422);
        }

        // Capture mode (no student yet): just read the card and hand the UID back.
        if (!$command->student_id) {
            if (RfidCard::where('uid', $uid)->exists()) {
                // Keep the command open so another card can be tapped.
                $command->update(['result' => ['uid' => $uid, 'error' => 'This card is already assigned to a student. Tap a different card.']]);
                return response()->json(['accepted' => false, 'message' => 'Card already assigned to a student.'], 422);
            }

            $command->update([
                'status'       => 'COMPLETED',
                'completed_at' => now(),
                'result'       => ['uid' => $uid],
            ]);

            return response()->json([
                'accepted'     => true,
                'message'      => 'Card read.',
                'uid'          => $uid,
                'student_name' => $uid, // shown on line 2 of the LCD
            ]);
        }


        if (!$command->student || $command->student->enrollment_status !== 'ACTIVE') {
            $command->update(['status' => 'FAILED', 'completed_at' => now(), 'result' => ['message' => 'Student is not active.']]);
            return response()->json(['accepted' => false, 'message' => 'Student is not active.'], 422);
        }

        if (RfidCard::where('uid', $uid)->exists()) {
            $command->update(['status' => 'FAILED', 'completed_at' => now(), 'result' => ['uid' => $uid, 'message' => 'UID already registered.']]);
            ScanLog::create([
                'device_id' => $device->id,
                'student_id' => $command->student_id,
                'uid' => $uid,
                'result' => 'REJECTED',
                'reason' => 'RFID UID already registered.',
                'payload' => ['command_id' => $command->id, 'mode' => 'REGISTRATION'],
                'scanned_at' => now(),
            ]);
            return response()->json(['accepted' => false, 'message' => 'This RFID card is already assigned to a student.'], 422);
        }

        if ($command->student->rfidCards()->where('status', 'ACTIVE')->exists()) {
            $command->update(['status' => 'FAILED', 'completed_at' => now(), 'result' => ['message' => 'Student already has an active card.']]);
            return response()->json(['accepted' => false, 'message' => 'Student already has an active card. Deactivate the old card first.'], 422);
        }

        $card = DB::transaction(function () use ($command, $uid, $device) {
            $previousCard = $command->student->rfidCards()
                ->whereIn('status', ['LOST', 'INACTIVE'])
                ->latest('id')
                ->first();

            $card = RfidCard::create([
                'student_id' => $command->student_id,
                'uid' => $uid,
                'status' => 'ACTIVE',
                'assigned_at' => now(),
            ]);

            if ($previousCard) {
                $previousCard->update([
                    'status' => 'REPLACED',
                    'replaced_by_card_id' => $card->id,
                ]);
            }

            $command->update([
                'status' => 'COMPLETED',
                'completed_at' => now(),
                'result' => ['uid' => $uid, 'rfid_card_id' => $card->id],
            ]);
            ScanLog::create([
                'device_id' => $device->id,
                'student_id' => $command->student_id,
                'uid' => $uid,
                'result' => 'ACCEPTED',
                'reason' => 'RFID card registered.',
                'payload' => ['command_id' => $command->id, 'mode' => 'REGISTRATION'],
                'scanned_at' => now(),
            ]);
            return $card;
        });

        return response()->json([
            'accepted' => true,
            'message' => 'RFID card registered successfully.',
            'uid' => $card->uid,
            'student_name' => $command->student->full_name,
        ]);
    }

    public function scan(Request $request)
    {
        $data = $request->validate([
            'uid' => ['required', 'string', 'max:32'],
            'scan_reference' => ['required', 'string', 'max:100'],
        ]);

        $device = $this->device($request);
        $uid = strtoupper(preg_replace('/[^A-F0-9]/i', '', $data['uid']));
        $reference = $data['scan_reference'];

        if ($uid === '' || strlen($uid) < 4 || strlen($uid) > 20) {
            return response()->json(['accepted' => false, 'duplicate' => false, 'status' => 'REJECTED', 'message' => 'Invalid RFID UID format.']);
        }

        $priorLog = ScanLog::where('device_id', $device->id)->where('scan_reference', $reference)->first();
        if ($priorLog) {
            $priorRecord = AttendanceRecord::where('scan_reference', $reference)->first();
            return response()->json([
                'accepted' => $priorLog->result === 'ACCEPTED',
                'duplicate' => true,
                'status' => $priorLog->result,
                'message' => $priorRecord
                    ? 'Already recorded at ' . $priorRecord->scanned_at->format('h:i A') . '.'
                    : ($priorLog->reason ?: 'This scan request was already processed.'),
            ]);
        }

        $existingRef = AttendanceRecord::with('student')
            ->where('scan_reference', $reference)->first();
        if ($existingRef) {
            return response()->json([
                'accepted' => true,
                'duplicate' => true,
                'status' => $existingRef->status,
                'message' => 'This scan request was already processed at ' . $existingRef->scanned_at->format('h:i A') . '.',
            ]);
        }

        $session = AttendanceSession::with(['subject', 'section'])
            ->where('device_id', $device->id)
            ->where('status', 'ACTIVE')
            ->latest('activated_at')
            ->first();

        $card = RfidCard::with('student')
            ->where('uid', $uid)
            ->where('status', 'ACTIVE')
            ->first();

        $reject = function (string $reason, string $result = 'REJECTED', ?int $studentId = null) use ($device, $session, $uid, $reference, $data) {
            ScanLog::create([
                'device_id' => $device->id,
                'session_id' => $session?->id,
                'student_id' => $studentId,
                'uid' => $uid,
                'scan_reference' => $reference,
                'result' => $result,
                'reason' => $reason,
                'payload' => $data,
                'scanned_at' => now(),
            ]);
            return response()->json(['accepted' => false, 'duplicate' => false, 'status' => $result, 'message' => $reason]);
        };

        if (!$session) {
            return $reject('Scanner is inactive or there is no active attendance session.');
        }

        if (!$card || !$card->student) {
            return $reject('Unknown or inactive RFID card.');
        }

        $student = $card->student;
        if ($student->enrollment_status !== 'ACTIVE') {
            return $reject('Student is inactive. Attendance was not recorded.', 'REJECTED', $student->id);
        }

        if (
            (int) $student->section_id !== (int) $session->section_id ||
            (int) $student->year_level_id !== (int) $session->year_level_id
        ) {
            return $reject('Student is not enrolled in the selected section.', 'REJECTED', $student->id);
        }

        $isEnrolled = $student->subjects()->where('subjects.id', $session->subject_id)->exists();
        if (!$isEnrolled) {
            return $reject('Student is not enrolled in the selected subject.', 'REJECTED', $student->id);
        }

        if ($session->attendance_type === 'TIME_OUT') {
            $hasTimeIn = AttendanceRecord::where('student_id', $student->id)
                ->whereIn('status', ['PRESENT', 'LATE'])
                ->whereHas('session', fn($q) => $q
                    ->where('subject_id', $session->subject_id)
                    ->where('attendance_type', 'TIME_IN')
                    ->whereDate('session_date', $session->session_date->toDateString()))
                ->exists();
            if (!$hasTimeIn) {
                return $reject('No accepted Time In record was found for this student and subject today.', 'REJECTED', $student->id);
            }
        }

        if ($session->session_date->toDateString() !== now()->toDateString()) {
            return $reject('This attendance session is not scheduled for today.', 'REJECTED', $student->id);
        }

        $now = now();
        $start = now()->setTimeFromTimeString((string) $session->start_time);
        $end = now()->setTimeFromTimeString((string) $session->end_time)->addMinutes($session->grace_period_minutes);
        if ($now->lessThan($start)) {
            return $reject('Attendance opens at ' . $start->format('h:i A') . '. Please scan again then.', 'REJECTED', $student->id);
        }
        if ($now->greaterThan($end)) {
            return $reject('The attendance session has ended. Ask the administrator to review the session.', 'REJECTED', $student->id);
        }

        $duplicate = AttendanceRecord::where('session_id', $session->id)
            ->where('student_id', $student->id)
            ->where('attendance_type', $session->attendance_type)
            ->first();

        if ($duplicate) {
            ScanLog::create([
                'device_id' => $device->id,
                'session_id' => $session->id,
                'student_id' => $student->id,
                'uid' => $uid,
                'scan_reference' => $reference,
                'result' => 'DUPLICATE',
                'reason' => 'Duplicate ' . $session->attendance_type . ' scan.',
                'payload' => $data,
                'scanned_at' => now(),
            ]);
            return response()->json([
                'accepted' => false,
                'duplicate' => true,
                'status' => 'DUPLICATE',
                'message' => 'Already recorded at ' . $duplicate->scanned_at->format('h:i A') . '.',
                'recorded_at' => $duplicate->scanned_at->toIso8601String(),
            ]);
        }

        $status = 'RECORDED';
        if ($session->attendance_type === 'TIME_IN') {
            $lateAt = $start->copy()->addMinutes($session->grace_period_minutes);
            $status = $now->greaterThan($lateAt) ? 'LATE' : 'PRESENT';
        }

        try {
            $record = DB::transaction(function () use ($session, $student, $card, $device, $reference, $status, $uid, $data) {
                $record = AttendanceRecord::create([
                    'session_id' => $session->id,
                    'student_id' => $student->id,
                    'rfid_card_id' => $card->id,
                    'attendance_type' => $session->attendance_type,
                    'scanned_at' => now(),
                    'status' => $status,
                    'device_id' => $device->id,
                    'scan_reference' => $reference,
                ]);
                ScanLog::create([
                    'device_id' => $device->id,
                    'session_id' => $session->id,
                    'student_id' => $student->id,
                    'uid' => $uid,
                    'scan_reference' => $reference,
                    'result' => 'ACCEPTED',
                    'reason' => $status,
                    'payload' => $data,
                    'scanned_at' => now(),
                ]);
                return $record;
            });
        } catch (\Illuminate\Database\QueryException $exception) {
            $duplicate = AttendanceRecord::where('session_id', $session->id)
                ->where('student_id', $student->id)
                ->where('attendance_type', $session->attendance_type)->first();
            if ($duplicate) {
                return response()->json([
                    'accepted' => false,
                    'duplicate' => true,
                    'status' => 'DUPLICATE',
                    'message' => 'Already recorded at ' . $duplicate->scanned_at->format('h:i A') . '.',
                ]);
            }
            throw $exception;
        }

        return response()->json([
            'accepted' => true,
            'duplicate' => false,
            'status' => $record->status,
            'message' => $student->full_name . ' - ' . $record->status . ' saved.',
            'student_name' => $student->full_name,
            'student_number' => $student->student_id,
            'recorded_at' => $record->scanned_at->toIso8601String(),
        ]);
    }
}
