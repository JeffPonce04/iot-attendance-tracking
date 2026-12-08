<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>RFID Attendance Report</title>
    <style>
        body { font-family: DejaVu Sans, sans-serif; font-size: 9px; color: #202124; }
        h1 { font-size: 18px; margin-bottom: 4px; }
        .meta { color: #555; margin-bottom: 14px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #cfd3d8; padding: 5px; text-align: left; }
        th { background: #f1f3f5; }
    </style>
</head>
<body>
    <h1>Student Attendance Report</h1>
    <div class="meta">Generated: {{ now()->format('Y-m-d H:i:s') }} | Records: {{ $records->count() }}</div>
    <table>
        <thead>
            <tr>
                <th>Student ID</th><th>Student Name</th><th>Academic Year</th><th>Year</th><th>Section</th>
                <th>Subject</th><th>Session Date</th><th>Type</th><th>Scanned At</th><th>Status</th><th>Device</th>
            </tr>
        </thead>
        <tbody>
        @forelse($records as $record)
            <tr>
                <td>{{ $record->student?->student_id }}</td>
                <td>{{ $record->student?->full_name }}</td>
                <td>{{ $record->session?->academicYear?->name }}</td>
                <td>{{ $record->session?->yearLevel?->name }}</td>
                <td>{{ $record->session?->section?->name }}</td>
                <td>{{ $record->session?->subject?->name }}</td>
                <td>{{ $record->session?->session_date?->format('Y-m-d') }}</td>
                <td>{{ $record->attendance_type }}</td>
                <td>{{ $record->scanned_at?->format('Y-m-d h:i A') }}</td>
                <td>{{ $record->status }}</td>
                <td>{{ $record->device?->name }}</td>
            </tr>
        @empty
            <tr><td colspan="11">No attendance records match the selected filters.</td></tr>
        @endforelse
        </tbody>
    </table>
</body>
</html>
