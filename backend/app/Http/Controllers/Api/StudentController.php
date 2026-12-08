<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Device;
use App\Models\DeviceCommand;
use App\Models\Student;
use App\Models\Section;
use App\Models\Subject;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class StudentController extends Controller
{
    public function index(Request $request)
    {
        $students = Student::query()
            ->with(['yearLevel:id,name,code', 'section:id,name,academic_year_id', 'subjects:id,code,name,section_id', 'activeRfidCard:rfid_cards.id,rfid_cards.student_id,rfid_cards.uid,rfid_cards.status,rfid_cards.assigned_at'])
            ->withCount([
                'attendanceRecords' => fn($q) => $q->where('attendance_type', 'TIME_IN')->whereIn('status', ['PRESENT', 'LATE']),
                'attendanceRecords as absent_count' => fn($q) => $q->where('attendance_type', 'TIME_IN')->where('status', 'ABSENT'),
                'attendanceRecords as time_out_count' => fn($q) => $q->where('attendance_type', 'TIME_OUT')->where('status', 'RECORDED'),
            ])
            ->when($request->filled('search'), function ($query) use ($request) {
                $term = '%' . $request->string('search')->trim() . '%';
                $query->where(fn($q) => $q->where('student_id', 'like', $term)->orWhere('full_name', 'like', $term));
            })
            ->when($request->filled('status'), fn($q) => $q->where('enrollment_status', $request->input('status')))
            ->when($request->filled('year_level_id'), fn($q) => $q->where('year_level_id', $request->integer('year_level_id')))
            ->when($request->filled('section_id'), fn($q) => $q->where('section_id', $request->integer('section_id')))
            ->orderBy('full_name')
            ->paginate(min(max($request->integer('per_page', 100), 1), 500));

        return response()->json($students);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'student_id' => ['required', 'string', 'max:60', 'unique:students,student_id'],
            'full_name' => ['required', 'string', 'max:150'],
            'gender' => ['nullable', Rule::in(['Male', 'Female', 'Other'])],
            'year_level_id' => ['required', 'exists:year_levels,id'],
            'section_id' => ['required', 'exists:sections,id'],
            'enrollment_status' => ['nullable', Rule::in(['ACTIVE', 'INACTIVE'])],
            'registered_at' => ['nullable', 'date'],
            'subject_ids' => ['sometimes', 'array'],
            'subject_ids.*' => ['integer', 'exists:subjects,id'],
        ]);

        $section = Section::findOrFail($data['section_id']);
        if (
            (int) $section->year_level_id !== (int) $data['year_level_id'] || $section->status !== 'ACTIVE' ||
            $section->yearLevel->status !== 'ACTIVE' || $section->academicYear->status !== 'ACTIVE'
        ) {
            return response()->json(['message' => 'The selected section does not belong to the selected active year level or academic year.'], 422);
        }

        $student = DB::transaction(function () use ($data, $section) {
            $student = Student::create([
                'student_id' => $data['student_id'],
                'full_name' => $data['full_name'],
                'gender' => $data['gender'] ?? null,
                'year_level_id' => $data['year_level_id'],
                'section_id' => $data['section_id'],
                'enrollment_status' => $data['enrollment_status'] ?? 'ACTIVE',
                'registered_at' => $data['registered_at'] ?? now()->toDateString(),
            ]);

            $subjectIds = $data['subject_ids'] ?? [];
            if ($subjectIds) {
                $valid = Subject::whereIn('id', $subjectIds)
                    ->where('section_id', $section->id)
                    ->where('year_level_id', $section->year_level_id)
                    ->where('status', 'ACTIVE')
                    ->pluck('id')->all();
                if (count($valid) !== count(array_unique($subjectIds))) {
                    abort(422, 'One or more selected subjects are not assigned to this section.');
                }
                $student->subjects()->sync($valid);
            }
            return $student;
        });

        return response()->json(['student' => $student->load(['yearLevel', 'section', 'subjects', 'activeRfidCard'])], 201);
    }

    public function show(Student $student)
    {
        $student->load([
            'yearLevel',
            'section.academicYear',
            'subjects.teacher',
            'rfidCards' => fn($q) => $q->latest(),
            'attendanceRecords.session.subject',
            'attendanceRecords.session.section',
        ]);

        $records = $student->attendanceRecords;
        $timeIns = $records->where('attendance_type', 'TIME_IN');
        $timeOuts = $records->where('attendance_type', 'TIME_OUT');
        $attendedTimeIns = $timeIns->whereIn('status', ['PRESENT', 'LATE']);
        $completedTimeOuts = $timeOuts->where('status', 'RECORDED');
        $enrolledSubjectIds = $student->subjects()->pluck('subjects.id');

        $eligibleSessions = \App\Models\AttendanceSession::where('section_id', $student->section_id)
            ->where('year_level_id', $student->year_level_id)
            ->where('attendance_type', 'TIME_IN')
            ->where('status', 'CLOSED')
            ->whereIn('subject_id', $enrolledSubjectIds)
            ->count();

        $attendedSessions = $attendedTimeIns->filter(fn($record) => $record->session?->status === 'CLOSED')->count();

        $incompleteTimeOuts = $attendedTimeIns->filter(function ($timeIn) use ($completedTimeOuts) {
            $session = $timeIn->session;
            if (!$session) return false;
            $timeOutSessionClosed = \App\Models\AttendanceSession::where('subject_id', $session->subject_id)
                ->where('attendance_type', 'TIME_OUT')
                ->where('status', 'CLOSED')
                ->whereDate('session_date', $session->session_date?->toDateString())
                ->exists();
            if (!$timeOutSessionClosed) return false;
            return !$completedTimeOuts->contains(function ($timeOut) use ($session) {
                return $timeOut->session
                    && $timeOut->session->session_date?->toDateString() === $session->session_date?->toDateString()
                    && (int) $timeOut->session->subject_id === (int) $session->subject_id;
            });
        })->count();

        return response()->json([
            'student' => $student,
            'attendance_summary' => [
                'present' => $timeIns->where('status', 'PRESENT')->count(),
                'late' => $timeIns->where('status', 'LATE')->count(),
                'time_out_records' => $completedTimeOuts->count(),
                'incomplete_time_outs' => $incompleteTimeOuts,
                'eligible_scheduled_sessions' => $eligibleSessions,
                'attendance_percentage' => $eligibleSessions > 0 ? round(($attendedSessions / $eligibleSessions) * 100, 1) : null,
                'percentage_note' => $eligibleSessions > 0
                    ? 'Attendance percentage = present/late Time In records divided by eligible closed Time In sessions for the student\'s enrolled subjects.'
                    : 'No eligible closed Time In sessions are available yet, so an attendance percentage cannot be calculated.',
            ],
        ]);
    }

    public function update(Request $request, Student $student)
    {
        $data = $request->validate([
            'student_id' => ['sometimes', 'required', 'string', 'max:60', Rule::unique('students', 'student_id')->ignore($student->id)],
            'full_name' => ['sometimes', 'required', 'string', 'max:150'],
            'gender' => ['nullable', Rule::in(['Male', 'Female', 'Other'])],
            'year_level_id' => ['sometimes', 'required', 'exists:year_levels,id'],
            'section_id' => ['sometimes', 'required', 'exists:sections,id'],
            'enrollment_status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
            'registered_at' => ['nullable', 'date'],
            'subject_ids' => ['sometimes', 'array'],
            'subject_ids.*' => ['integer', 'exists:subjects,id'],
        ]);

        $yearLevelId = $data['year_level_id'] ?? $student->year_level_id;
        $sectionId = $data['section_id'] ?? $student->section_id;
        $section = Section::findOrFail($sectionId);
        if (
            (int) $section->year_level_id !== (int) $yearLevelId || $section->status !== 'ACTIVE' ||
            $section->yearLevel->status !== 'ACTIVE' || $section->academicYear->status !== 'ACTIVE'
        ) {
            return response()->json(['message' => 'The selected section does not belong to the selected active year level or academic year.'], 422);
        }

        DB::transaction(function () use ($student, $data, $section) {
            $sectionChanged = (int) $student->section_id !== (int) $section->id;
            $student->update(collect($data)->except('subject_ids')->all());
            if ($sectionChanged && !array_key_exists('subject_ids', $data)) {
                $student->subjects()->detach();
            }
            if (array_key_exists('subject_ids', $data)) {
                $ids = $data['subject_ids'] ?? [];
                $valid = Subject::whereIn('id', $ids)
                    ->where('section_id', $section->id)
                    ->where('year_level_id', $section->year_level_id)
                    ->where('status', 'ACTIVE')
                    ->pluck('id')->all();
                if (count($valid) !== count(array_unique($ids))) {
                    abort(422, 'One or more selected subjects are not assigned to this section.');
                }
                $student->subjects()->sync($valid);
            }
        });

        return response()->json(['student' => $student->fresh()->load(['yearLevel', 'section', 'subjects', 'activeRfidCard'])]);
    }

    public function archive(Student $student)
    {
        $before = $student->only(['student_id', 'full_name', 'enrollment_status']);
        $student->update(['enrollment_status' => 'INACTIVE']);
        AuditLog::create([
            'user_id' => request()->user()->id,
            'auditable_type' => Student::class,
            'auditable_id' => $student->id,
            'action' => 'STUDENT_ARCHIVED',
            'before_data' => $before,
            'after_data' => $student->only(['student_id', 'full_name', 'enrollment_status']),
            'ip_address' => request()->ip(),
        ]);
        return response()->json(['message' => 'Student deactivated. Attendance history has been retained.']);
    }

    public function startRfidRegistration(Request $request, Student $student)
    {
        $data = $request->validate(['device_id' => ['required', 'exists:devices,id']]);
        if ($student->enrollment_status !== 'ACTIVE') {
            return response()->json(['message' => 'Only active students can be assigned an RFID card.'], 422);
        }
        if ($student->rfidCards()->where('status', 'ACTIVE')->exists()) {
            return response()->json(['message' => 'This student already has an active RFID card. Deactivate or mark the old card as lost before replacing it.'], 422);
        }

        $device = Device::whereKey($data['device_id'])->where('is_enabled', true)->first();
        if (!$device) {
            return response()->json(['message' => 'The selected ESP32 device is disabled.'], 422);
        }
        DeviceCommand::where('device_id', $device->id)
            ->where('command_type', 'REGISTER_RFID')
            ->whereIn('status', ['PENDING', 'DELIVERED'])
            ->update(['status' => 'CANCELLED']);

        $command = DeviceCommand::create([
            'device_id' => $device->id,
            'student_id' => $student->id,
            'command_type' => 'REGISTER_RFID',
            'status' => 'PENDING',
            'payload' => ['student_id' => $student->id, 'student_number' => $student->student_id, 'student_name' => $student->full_name],
            'expires_at' => now()->addMinutes(5),
        ]);

        return response()->json([
            'message' => 'RFID registration mode sent to the selected ESP32. Tap the physical card on the reader.',
            'command' => $command,
        ], 201);
    }


    public function uploadPhoto(Request $request, Student $student)
    {
        $request->validate([
            'photo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        $old = $student->photo_path;
        $path = $request->file('photo')->store('students', 'public');
        $student->update(['photo_path' => $path]);

        if ($old && $old !== $path) {
            \Illuminate\Support\Facades\Storage::disk('public')->delete($old);
        }

        return response()->json(['message' => 'Profile picture updated.', 'student' => $student->fresh()]);
    }

    public function import(Request $request)
    {
        $request->validate(['file' => ['required', 'file', 'mimes:csv,txt,xlsx,xls', 'max:5120']]);
        $file = $request->file('file');
        $extension = strtolower($file->getClientOriginalExtension());

        if (in_array($extension, ['csv', 'txt'], true)) {
            $handle = fopen($file->getRealPath(), 'r');
            if (!$handle) return response()->json(['message' => 'Unable to read the uploaded CSV file.'], 422);
            $rows = [];
            while (($row = fgetcsv($handle)) !== false) $rows[] = $row;
            fclose($handle);
        } else {
            $sheet = \PhpOffice\PhpSpreadsheet\IOFactory::load($file->getRealPath())->getActiveSheet();
            $rows = $sheet->toArray(null, true, true, false);
        }

        if (count($rows) < 1) {
            return response()->json(['message' => 'The uploaded file is empty.'], 422);
        }

        $header = array_map(fn($v) => strtolower(trim((string) $v)), array_shift($rows));
        $expected = ['student_id', 'full_name', 'gender', 'year_level_code', 'section_name'];
        if (array_slice($header, 0, 5) !== $expected) {
            return response()->json(['message' => 'File headers must be: ' . implode(',', $expected)], 422);
        }

        $created = 0;
        $errors = [];
        foreach ($rows as $index => $row) {
            $line = $index + 2;
            $row = array_values($row);
            if (count($row) < 5) {
                $errors[] = "Line {$line}: incomplete row.";
                continue;
            }
            [$studentId, $fullName, $gender, $yearCode, $sectionName] = array_map('trim', array_slice($row, 0, 5));
            if ($studentId === '' || $fullName === '') {
                $errors[] = "Line {$line}: student ID and full name are required.";
                continue;
            }

            $year = \App\Models\YearLevel::where('code', $yearCode)->where('status', 'ACTIVE')->first();
            $section = $year
                ? Section::where('year_level_id', $year->id)
                ->where('name', $sectionName)
                ->where('status', 'ACTIVE')
                ->whereHas('academicYear', fn($q) => $q->where('is_current', true))
                ->first()
                : null;

            if (!$year || !$section) {
                $errors[] = "Line {$line}: active year level or current academic-year section was not found.";
                continue;
            }
            if (Student::where('student_id', $studentId)->exists()) {
                $errors[] = "Line {$line}: student ID {$studentId} already exists.";
                continue;
            }

            $student = Student::create([
                'student_id' => $studentId,
                'full_name' => $fullName,
                'gender' => in_array($gender, ['Male', 'Female', 'Other'], true) ? $gender : null,
                'year_level_id' => $year->id,
                'section_id' => $section->id,
                'enrollment_status' => 'ACTIVE',
                'registered_at' => now()->toDateString(),
            ]);

            // The template does not include subject codes. Imported students are
            // enrolled in the active subjects assigned to their selected section.
            $student->subjects()->sync(
                Subject::where('section_id', $section->id)->where('status', 'ACTIVE')->pluck('id')->all()
            );
            $created++;
        }

        return response()->json(['message' => "Imported {$created} student record(s).", 'created' => $created, 'errors' => $errors]);
    }
}
