<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AttendanceRecordController extends Controller
{
    public function index(Request $request)
    {
        $records = AttendanceRecord::with([
            'student:id,student_id,full_name,photo_path,section_id,year_level_id',
            'session:id,academic_year_id,year_level_id,section_id,subject_id,session_date,attendance_type',
            'session.academicYear:id,name',
            'session.section:id,name',
            'session.yearLevel:id,name',
            'session.subject:id,code,name',
            'device:id,name,device_code',
        ])
            ->when($request->filled('session_id'), fn($q) => $q->where('session_id', $request->integer('session_id')))
            ->when($request->filled('academic_year_id'), fn($q) => $q->whereHas('session', fn($s) => $s->where('academic_year_id', $request->integer('academic_year_id'))))
            ->when($request->filled('year_level_id'), fn($q) => $q->whereHas('session', fn($s) => $s->where('year_level_id', $request->integer('year_level_id'))))
            ->when($request->filled('section_id'), fn($q) => $q->whereHas('session', fn($s) => $s->where('section_id', $request->integer('section_id'))))
            ->when($request->filled('subject_id'), fn($q) => $q->whereHas('session', fn($s) => $s->where('subject_id', $request->integer('subject_id'))))
            ->when($request->filled('student'), fn($q) => $q->whereHas('student', fn($s) => $s->where(fn($w) => $w->where('student_id', 'like', '%' . $request->input('student') . '%')->orWhere('full_name', 'like', '%' . $request->input('student') . '%'))))->when($request->filled('date_from'), fn($q) => $q->whereHas('session', fn($s) => $s->whereDate('session_date', '>=', $request->input('date_from'))))
            ->when($request->filled('date_to'), fn($q) => $q->whereHas('session', fn($s) => $s->whereDate('session_date', '<=', $request->input('date_to'))))
            ->when($request->filled('status'), fn($q) => $q->where('status', $request->input('status')))
            ->when($request->filled('attendance_type'), fn($q) => $q->where('attendance_type', $request->input('attendance_type')))
            ->latest('scanned_at')
            ->paginate(min(max($request->integer('per_page', 100), 1), 500));

        return response()->json($records);
    }

    public function correct(Request $request, AttendanceRecord $record)
    {
        if (!in_array($request->user()->role, ['ADMIN', 'SUPER_ADMIN'], true)) {
            return response()->json(['message' => 'You are not authorized to correct attendance records.'], 403);
        }

        $data = $request->validate([
            'status' => ['required', Rule::in(['PRESENT', 'LATE', 'RECORDED', 'ABSENT'])],
            'scanned_at' => ['nullable', 'date', 'required_unless:status,ABSENT'],
            'reason' => ['required', 'string', 'min:5', 'max:1000'],
        ]);

        $allowedStatuses = $record->attendance_type === 'TIME_OUT'
            ? ['RECORDED', 'ABSENT']
            : ['PRESENT', 'LATE', 'ABSENT'];
        if (!in_array($data['status'], $allowedStatuses, true)) {
            return response()->json(['message' => 'The selected status is not valid for this attendance type.'], 422);
        }

        $before = $record->only(['status', 'scanned_at']);
        $record->update([
            'status' => $data['status'],
            'scanned_at' => $data['status'] === 'ABSENT' ? null : ($data['scanned_at'] ?? null),
            'corrected_by' => $request->user()->id,
            'corrected_at' => now(),
            'correction_reason' => $data['reason'],
        ]);

        AuditLog::create([
            'user_id' => $request->user()->id,
            'auditable_type' => AttendanceRecord::class,
            'auditable_id' => $record->id,
            'action' => 'ATTENDANCE_CORRECTED',
            'before_data' => $before,
            'after_data' => $record->only(['status', 'scanned_at']),
            'reason' => $data['reason'],
            'ip_address' => $request->ip(),
        ]);

        return response()->json(['message' => 'Attendance record corrected and audit log created.', 'record' => $record->fresh()->load(['student', 'session.subject', 'session.section'])]);
    }
}
