<?php

namespace App\Http\Controllers\Api;

use App\Exports\AttendanceExport;
use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use Illuminate\Http\Request;
use Maatwebsite\Excel\Facades\Excel;
use Barryvdh\DomPDF\Facade\Pdf;

class ReportController extends Controller
{
    private function filters(Request $request): array
    {
        return $request->validate([
            'session_id' => ['nullable', 'integer'],
            'academic_year_id' => ['nullable', 'integer'],
            'year_level_id' => ['nullable', 'integer'],
            'section_id' => ['nullable', 'integer'],
            'subject_id' => ['nullable', 'integer'],
            'student' => ['nullable', 'string', 'max:100'],
            'attendance_type' => ['nullable', 'in:TIME_IN,TIME_OUT'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'status' => ['nullable', 'in:PRESENT,LATE,RECORDED,ABSENT'],
        ]);
    }

    public function excel(Request $request)
    {
        return Excel::download(new AttendanceExport($this->filters($request)), 'rfid-attendance-report.xlsx');
    }

    public function pdf(Request $request)
    {
        $filters = $this->filters($request);
        $records = AttendanceRecord::with(['student', 'session.academicYear', 'session.yearLevel', 'session.section', 'session.subject', 'device'])
            ->when(!empty($filters['session_id']), fn($q) => $q->where('session_id', $filters['session_id']))
            ->when(!empty($filters['academic_year_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('academic_year_id', $filters['academic_year_id'])))
            ->when(!empty($filters['year_level_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('year_level_id', $filters['year_level_id'])))
            ->when(!empty($filters['section_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('section_id', $filters['section_id'])))
            ->when(!empty($filters['subject_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('subject_id', $filters['subject_id'])))
            ->when(!empty($filters['student']), fn($q) => $q->whereHas('student', fn($s) => $s->where(fn($w) => $w->where('student_id', 'like', '%' . $filters['student'] . '%')->orWhere('full_name', 'like', '%' . $filters['student'] . '%'))))->when(!empty($filters['attendance_type']), fn($q) => $q->where('attendance_type', $filters['attendance_type']))
            ->when(!empty($filters['date_from']), fn($q) => $q->whereHas('session', fn($s) => $s->whereDate('session_date', '>=', $filters['date_from'])))
            ->when(!empty($filters['date_to']), fn($q) => $q->whereHas('session', fn($s) => $s->whereDate('session_date', '<=', $filters['date_to'])))
            ->when(!empty($filters['status']), fn($q) => $q->where('status', $filters['status']))
            ->latest('scanned_at')->get();

        return Pdf::loadView('reports.attendance', ['records' => $records, 'filters' => $filters])
            ->setPaper('a4', 'landscape')
            ->download('rfid-attendance-report.pdf');
    }
}
