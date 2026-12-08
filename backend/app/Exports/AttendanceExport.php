<?php

namespace App\Exports;

use App\Models\AttendanceRecord;
use Maatwebsite\Excel\Concerns\FromCollection;
use Maatwebsite\Excel\Concerns\WithHeadings;

class AttendanceExport implements FromCollection, WithHeadings
{
    public function __construct(private array $filters = []) {}

    public function collection()
    {
        return AttendanceRecord::with(['student', 'session.academicYear', 'session.yearLevel', 'session.section', 'session.subject', 'device'])
            ->when(!empty($this->filters['session_id']), fn($q) => $q->where('session_id', $this->filters['session_id']))
            ->when(!empty($this->filters['academic_year_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('academic_year_id', $this->filters['academic_year_id'])))
            ->when(!empty($this->filters['year_level_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('year_level_id', $this->filters['year_level_id'])))
            ->when(!empty($this->filters['section_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('section_id', $this->filters['section_id'])))
            ->when(!empty($this->filters['subject_id']), fn($q) => $q->whereHas('session', fn($s) => $s->where('subject_id', $this->filters['subject_id'])))
            ->when(!empty($this->filters['student']), fn($q) => $q->whereHas('student', fn($s) => $s->where('student_id', 'like', '%'.$this->filters['student'].'%')->orWhere('full_name', 'like', '%'.$this->filters['student'].'%')))
            ->when(!empty($this->filters['attendance_type']), fn($q) => $q->where('attendance_type', $this->filters['attendance_type']))
            ->when(!empty($this->filters['date_from']), fn($q) => $q->whereHas('session', fn($s) => $s->whereDate('session_date', '>=', $this->filters['date_from'])))
            ->when(!empty($this->filters['date_to']), fn($q) => $q->whereHas('session', fn($s) => $s->whereDate('session_date', '<=', $this->filters['date_to'])))
            ->when(!empty($this->filters['status']), fn($q) => $q->where('status', $this->filters['status']))
            ->latest('scanned_at')->get()
            ->map(fn($r) => [
                $r->student?->student_id,
                $r->student?->full_name,
                $r->session?->academicYear?->name,
                $r->session?->yearLevel?->name,
                $r->session?->section?->name,
                $r->session?->subject?->name,
                $r->session?->session_date?->toDateString(),
                $r->attendance_type,
                $r->scanned_at?->format('Y-m-d H:i:s'),
                $r->status,
                $r->device?->name,
                $r->scan_reference,
            ]);
    }

    public function headings(): array
    {
        return ['Student ID', 'Student Name', 'Academic Year', 'Year Level', 'Section', 'Subject', 'Session Date', 'Attendance Type', 'Scanned At', 'Status', 'Device', 'Scan Reference'];
    }
}
