<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicYear;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\Device;
use App\Models\Section;
use App\Models\Subject;
use App\Models\Student;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AttendanceSessionController extends Controller
{
    public function index(Request $request)
    {
        $sessions = AttendanceSession::with(['academicYear', 'yearLevel', 'section', 'subject', 'teacher', 'device'])
            ->when($request->filled('date'), fn($q) => $q->whereDate('session_date', $request->input('date')))
            ->when($request->filled('status'), fn($q) => $q->where('status', $request->input('status')))
            ->when($request->filled('section_id'), fn($q) => $q->where('section_id', $request->integer('section_id')))
            ->latest('session_date')->latest()->paginate(100);

        return response()->json($sessions);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'academic_year_id' => ['required', 'exists:academic_years,id'],
            'year_level_id' => ['required', 'exists:year_levels,id'],
            'section_id' => ['required', 'exists:sections,id'],
            'subject_id' => ['required', 'exists:subjects,id'],
            'teacher_id' => ['nullable', 'exists:teachers,id'],
            'device_id' => ['required', 'exists:devices,id'],
            'session_date' => ['required', 'date', 'after_or_equal:today'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'attendance_type' => ['required', Rule::in(['TIME_IN', 'TIME_OUT'])],
            'grace_period_minutes' => ['required', 'integer', 'min:0', 'max:180'],
        ]);

        $section = Section::findOrFail($data['section_id']);
        $subject = Subject::findOrFail($data['subject_id']);
        $device = Device::whereKey($data['device_id'])->where('is_enabled', true)->first();

        if (!$device) return response()->json(['message' => 'Selected device is disabled or unavailable.'], 422);
        if (
            (int) $section->academic_year_id !== (int) $data['academic_year_id'] ||
            (int) $section->year_level_id !== (int) $data['year_level_id'] ||
            $section->status !== 'ACTIVE' ||
            $section->academicYear->status !== 'ACTIVE' ||
            $section->yearLevel->status !== 'ACTIVE'
        ) {
            return response()->json(['message' => 'The section does not match the selected academic year and year level.'], 422);
        }
        if (
            (int) $subject->section_id !== (int) $section->id ||
            (int) $subject->year_level_id !== (int) $data['year_level_id'] ||
            (int) $subject->academic_year_id !== (int) $data['academic_year_id'] ||
            $subject->status !== 'ACTIVE'
        ) {
            return response()->json(['message' => 'The subject is not assigned to the selected section, year level, or academic year.'], 422);
        }

        $session = AttendanceSession::create($data + ['status' => 'DRAFT', 'created_by' => $request->user()->id]);
        return response()->json(['session' => $session->load(['academicYear', 'yearLevel', 'section', 'subject', 'teacher', 'device'])], 201);
    }

    public function show(AttendanceSession $session)
    {
        return response()->json(['session' => $session->load(['academicYear', 'yearLevel', 'section', 'subject', 'teacher', 'device'])]);
    }

    public function activate(Request $request, AttendanceSession $session)
    {
        if ($session->status === 'ACTIVE') {
            return response()->json(['message' => 'This session is already active.', 'session' => $session]);
        }
        if (!in_array($session->status, ['DRAFT'], true)) {
            return response()->json(['message' => 'Only a draft session can be activated.'], 422);
        }
        if (!$session->device->is_enabled) {
            return response()->json(['message' => 'The selected ESP32 device is disabled.'], 422);
        }
        $now = now();
        $start = $now->copy()->setTimeFromTimeString((string) $session->start_time);
        $end = $now->copy()->setTimeFromTimeString((string) $session->end_time);

        if ($session->session_date->toDateString() !== $now->toDateString()) {
            return response()->json([
                'message' => 'This session is scheduled for ' . $session->session_date->format('M d, Y') . '. It can only be started on that date.',
            ], 422);
        }
        if ($now->lessThan($start)) {
            return response()->json([
                'message' => 'This session starts at ' . $start->format('h:i A') . '. It is only ' . $now->format('h:i A') . ' now, so the scanner cannot be started yet.',
            ], 422);
        }
        if ($now->greaterThan($end)) {
            return response()->json([
                'message' => 'This session ended at ' . $end->format('h:i A') . '. Create a new session with the correct time.',
            ], 422);
        }

        if (AttendanceSession::where('device_id', $session->device_id)->where('status', 'ACTIVE')->exists()) {
            return response()->json(['message' => 'This device already has an active attendance session. Close it before starting another.'], 422);
        }
        $eligibleCount = Student::where('section_id', $session->section_id)
            ->where('year_level_id', $session->year_level_id)
            ->where('enrollment_status', 'ACTIVE')
            ->whereHas('subjects', fn($q) => $q->where('subjects.id', $session->subject_id))
            ->count();
        if ($eligibleCount < 1) {
            return response()->json(['message' => 'There are no active students enrolled in this section and subject.'], 422);
        }

        $session->update(['status' => 'ACTIVE', 'activated_at' => now()]);
        return response()->json(['message' => 'Scanner session activated. The ESP32 will receive it on its next status poll.', 'session' => $session->fresh()->load(['section', 'subject', 'device'])]);
    }

    public function close(Request $request, AttendanceSession $session)
    {
        if ($session->status !== 'ACTIVE') {
            return response()->json(['message' => 'This session is not active.'], 422);
        }
        $this->createAbsentRecords($session);
        $session->update(['status' => 'CLOSED', 'closed_at' => now()]);
        return response()->json(['message' => 'Attendance session closed. Unscanned eligible students were recorded as absent.', 'summary' => $this->summaryData($session)]);
    }

    public function summary(AttendanceSession $session)
    {
        return response()->json(['summary' => $this->summaryData($session)]);
    }



    public function excuse(Request $request, AttendanceSession $session)
    {
        $data = $request->validate([
            'student_id' => ['required', 'integer', 'exists:students,id'],
            'reason' => ['required', 'string', 'max:500'],
        ]);

        if ($session->status === 'DRAFT') {
            return response()->json(['message' => 'Activate the session before excusing students.'], 422);
        }
        if (!$this->eligibleStudentsQuery($session)->whereKey($data['student_id'])->exists()) {
            return response()->json(['message' => 'This student is not part of this session.'], 422);
        }

        $key = [
            'session_id' => $session->id,
            'student_id' => $data['student_id'],
            'attendance_type' => $session->attendance_type,
        ];
        $existing = AttendanceRecord::where($key)->first();
        if ($existing && in_array($existing->status, ['PRESENT', 'LATE', 'RECORDED'], true)) {
            return response()->json(['message' => 'This student already has a scan, so they cannot be excused.'], 422);
        }

        AttendanceRecord::updateOrCreate($key, [
            'rfid_card_id' => null,
            'scanned_at' => null,
            'status' => 'EXCUSED',
            'excuse_reason' => trim($data['reason']),
            'excused_at' => now(),
            'device_id' => $session->device_id,
            'scan_reference' => 'EXCUSED-' . $session->id . '-' . $data['student_id'] . '-' . $session->attendance_type,
        ]);

        return response()->json(['message' => 'Student excused.', 'summary' => $this->summaryData($session)]);
    }

    public function removeScan(Request $request, AttendanceSession $session)
    {
        $data = $request->validate(['student_id' => ['required', 'integer']]);

        if ($session->status !== 'ACTIVE') {
            return response()->json(['message' => 'Scans can only be removed while the session is active.'], 422);
        }

        $deleted = AttendanceRecord::where('session_id', $session->id)
            ->where('attendance_type', $session->attendance_type)
            ->where('student_id', $data['student_id'])
            ->whereNotNull('scanned_at')
            ->delete();

        if (! $deleted) {
            return response()->json(['message' => 'This student has no scan in this session.'], 404);
        }

        return response()->json(['message' => 'Scan removed. The student can scan again.']);
    }

    public function unexcuse(
        Request $request,
        AttendanceSession $session
    ) {
        $data = $request->validate(['student_id' => ['required', 'integer', 'exists:students,id']]);

        $record = AttendanceRecord::where([
            'session_id' => $session->id,
            'student_id' => $data['student_id'],
            'attendance_type' => $session->attendance_type,
            'status' => 'EXCUSED',
        ])->first();

        if (!$record) {
            return response()->json(['message' => 'This student is not excused.'], 422);
        }

        if ($session->status === 'CLOSED') {
            // Closed session: go back to absent.
            $record->update([
                'status' => 'ABSENT',
                'excuse_reason' => null,
                'excused_at' => null,
                'scan_reference' => 'ABSENT-' . $session->id . '-' . $data['student_id'] . '-' . $session->attendance_type,
            ]);
        } else {
            // Active session: go back to pending (no record).
            $record->delete();
        }

        return response()->json(['message' => 'Excuse removed.', 'summary' => $this->summaryData($session)]);
    }

    private function eligibleStudentsQuery(AttendanceSession $session)
    {
        $query = Student::where('section_id', $session->section_id)
            ->where('year_level_id', $session->year_level_id)
            ->where('enrollment_status', 'ACTIVE')
            ->whereHas('subjects', fn($q) => $q->where('subjects.id', $session->subject_id));

        if ($session->attendance_type === 'TIME_OUT') {
            $query->whereHas('attendanceRecords', function ($records) use ($session) {
                $records->where('attendance_type', 'TIME_IN')
                    ->whereIn('status', ['PRESENT', 'LATE'])
                    ->whereHas('session', fn($s) => $s
                        ->where('subject_id', $session->subject_id)
                        ->where('attendance_type', 'TIME_IN')
                        ->whereDate('session_date', $session->session_date->toDateString()));
            });
        }

        return $query;
    }

    private function createAbsentRecords(AttendanceSession $session): void
    {
        $eligibleStudents = $this->eligibleStudentsQuery($session)->get(['id']);

        foreach ($eligibleStudents as $student) {
            AttendanceRecord::firstOrCreate(
                [
                    'session_id' => $session->id,
                    'student_id' => $student->id,
                    'attendance_type' => $session->attendance_type,
                ],
                [
                    'rfid_card_id' => null,
                    'scanned_at' => null,
                    'status' => 'ABSENT',
                    'device_id' => $session->device_id,
                    'scan_reference' => 'ABSENT-' . $session->id . '-' . $student->id . '-' . $session->attendance_type,
                ]
            );
        }
    }

    private function summaryData(AttendanceSession $session): array
    {
        $eligible = $this->eligibleStudentsQuery($session)->get(['id', 'student_id', 'full_name', 'photo_path']);
        $records = AttendanceRecord::with('student:id,student_id,full_name,photo_path')->where('session_id', $session->id)
            ->where('attendance_type', $session->attendance_type)
            ->get()->keyBy('student_id');

        $rows = $eligible->map(function ($student) use ($records, $session) {
            $record = $records->get($student->id);
            return [
                'id' => $student->id,
                'student_id' => $student->student_id,
                'full_name' => $student->full_name,
                'excuse_reason' => $record?->excuse_reason,
                'photo_url' => $student->photo_url,
                'status' => $record?->status ?? ($session->status === 'CLOSED' ? 'ABSENT' : 'PENDING'),
                'scanned_at' => $record?->scanned_at?->toDateTimeString(),
            ];
        })->values();

        $latestScan = AttendanceRecord::with('student:id,student_id,full_name,photo_path')->where('session_id', $session->id)
            ->whereNotNull('scanned_at')
            ->latest('scanned_at')
            ->first();

        $isTimeOut = $session->attendance_type === 'TIME_OUT';
        $presentCount = $isTimeOut ? $rows->where('status', 'RECORDED')->count() : $rows->where('status', 'PRESENT')->count();
        $lateCount = $isTimeOut ? 0 : $rows->where('status', 'LATE')->count();
        $absentCount = $rows->where('status', 'ABSENT')->count();
        $pendingCount = $rows->where('status', 'PENDING')->count();
        $excusedCount = $rows->where('status', 'EXCUSED')->count();
        $attendedCount = $presentCount + $lateCount;

        return [
            'session' => $session->load(['academicYear', 'yearLevel', 'section', 'subject', 'teacher', 'device']),
            'attendance_type' => $session->attendance_type,
            'latest_scan' => $latestScan,
            'total' => $rows->count(),
            'present' => $presentCount,
            'late' => $lateCount,
            'absent' => $absentCount,
            'pending' => $pendingCount,
            'excused' => $excusedCount,
            'recorded' => $isTimeOut ? $presentCount : $attendedCount,
            'attendance_percentage' => $rows->count() ? round(($attendedCount / $rows->count()) * 100, 1) : 0,
            'students' => $rows,
        ];
    }
}
