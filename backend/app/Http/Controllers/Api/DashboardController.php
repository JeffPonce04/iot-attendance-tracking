<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\Device;
use App\Models\ScanLog;
use App\Models\Student;
use App\Models\YearLevel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function index(Request $request)
    {
        $days = $request->integer('range', 7) === 30 ? 30 : 7;
        $from = now()->subDays($days - 1)->startOfDay();
        $to = now()->endOfDay();

        $totalStudents = Student::where('enrollment_status', 'ACTIVE')->count();
        $todaySessions = AttendanceSession::whereDate('session_date', now()->toDateString())
            ->where('attendance_type', 'TIME_IN')
            ->whereIn('status', ['ACTIVE', 'CLOSED'])
            ->get(['id', 'section_id', 'year_level_id', 'subject_id']);
        $todaySessionIds = $todaySessions->pluck('id');

        $eligibleToday = 0;
        foreach ($todaySessions as $todaySession) {
            $eligibleToday += Student::where('section_id', $todaySession->section_id)
                ->where('year_level_id', $todaySession->year_level_id)
                ->where('enrollment_status', 'ACTIVE')
                ->whereHas('subjects', fn ($q) => $q->where('subjects.id', $todaySession->subject_id))
                ->count();
        }

        $presentToday = AttendanceRecord::whereIn('session_id', $todaySessionIds)->where('status', 'PRESENT')->count();
        $lateToday = AttendanceRecord::whereIn('session_id', $todaySessionIds)->where('status', 'LATE')->count();
        $absentToday = AttendanceRecord::whereIn('session_id', $todaySessionIds)->where('status', 'ABSENT')->count();
        $completedToday = $presentToday + $lateToday + $absentToday;
        $pendingToday = max(0, $eligibleToday - $completedToday);
        $attendanceRate = $eligibleToday > 0 ? round((($presentToday + $lateToday) / $eligibleToday) * 100, 1) : 0;

        $trendRows = AttendanceRecord::query()
            ->join('attendance_sessions', 'attendance_records.session_id', '=', 'attendance_sessions.id')
            ->selectRaw('DATE(attendance_sessions.session_date) as day')
            ->selectRaw("SUM(CASE WHEN attendance_records.status = 'PRESENT' THEN 1 ELSE 0 END) as present")
            ->selectRaw("SUM(CASE WHEN attendance_records.status = 'LATE' THEN 1 ELSE 0 END) as late")
            ->selectRaw("SUM(CASE WHEN attendance_records.status = 'ABSENT' THEN 1 ELSE 0 END) as absent")
            ->where('attendance_records.attendance_type', 'TIME_IN')
            ->whereBetween('attendance_sessions.session_date', [$from->toDateString(), $to->toDateString()])
            ->groupBy(DB::raw('DATE(attendance_sessions.session_date)'))
            ->orderBy('day')
            ->get()->keyBy('day');

        $labels = [];
        $presentSeries = [];
        $lateSeries = [];
        $absentSeries = [];
        for ($i = 0; $i < $days; $i++) {
            $day = $from->copy()->addDays($i)->toDateString();
            $labels[] = $day;
            $presentSeries[] = (int) ($trendRows[$day]->present ?? 0);
            $lateSeries[] = (int) ($trendRows[$day]->late ?? 0);
            $absentSeries[] = (int) ($trendRows[$day]->absent ?? 0);
        }

        $yearLevelDistribution = Student::query()
            ->join('year_levels', 'students.year_level_id', '=', 'year_levels.id')
            ->where('students.enrollment_status', 'ACTIVE')
            ->groupBy('year_levels.id', 'year_levels.name', 'year_levels.sort_order')
            ->orderBy('year_levels.sort_order')
            ->get(['year_levels.name as label', DB::raw('COUNT(students.id) as value')]);

        $yearLevelPerformance = YearLevel::where('status', 'ACTIVE')->orderBy('sort_order')->get()->map(function ($level) use ($todaySessions) {
            $sessions = $todaySessions->where('year_level_id', $level->id);
            $sessionIds = $sessions->pluck('id');
            $eligible = 0;
            foreach ($sessions as $session) {
                $eligible += Student::where('section_id', $session->section_id)
                    ->where('year_level_id', $session->year_level_id)
                    ->where('enrollment_status', 'ACTIVE')
                    ->whereHas('subjects', fn ($q) => $q->where('subjects.id', $session->subject_id))
                    ->count();
            }
            $present = AttendanceRecord::whereIn('session_id', $sessionIds)->where('status', 'PRESENT')->count();
            $late = AttendanceRecord::whereIn('session_id', $sessionIds)->where('status', 'LATE')->count();
            return [
                'label' => $level->name,
                'rate' => $eligible > 0 ? round((($present + $late) / $eligible) * 100, 1) : 0,
                'attended' => $present + $late,
                'eligible' => $eligible,
            ];
        });

        $hourly = AttendanceRecord::selectRaw('HOUR(scanned_at) as hour, COUNT(*) as total')
            ->where('attendance_type', 'TIME_IN')
            ->whereDate('scanned_at', now()->toDateString())
            ->groupBy(DB::raw('HOUR(scanned_at)'))
            ->orderBy('hour')->get()->keyBy('hour');

        $hourLabels = [];
        $hourValues = [];
        foreach ([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] as $hour) {
            $hourLabels[] = date('g A', mktime($hour, 0, 0));
            $hourValues[] = (int) ($hourly[$hour]->total ?? 0);
        }

        $recentScans = ScanLog::with(['student:id,student_id,full_name', 'device:id,name'])
            ->latest('scanned_at')->limit(10)->get();

        $devices = Device::query()->get()->map(function ($device) {
            $device->is_online = $device->last_seen_at && $device->last_seen_at->greaterThan(now()->subSeconds(30));
            $device->status = $device->is_online ? 'ONLINE' : 'OFFLINE';
            return $device;
        });

        return response()->json([
            'generated_at' => now()->toIso8601String(),
            'range' => $days,
            'stats' => [
                'total_students' => $totalStudents,
                'present_today' => $presentToday,
                'late_today' => $lateToday,
                'absent_today' => $absentToday,
                'attendance_rate' => $attendanceRate,
                'completed_attendance_slots_today' => $completedToday,
                'eligible_attendance_slots_today' => $eligibleToday,
                'pending_attendance_slots_today' => $pendingToday,
                'active_sessions' => AttendanceSession::where('status', 'ACTIVE')->count(),
                'rejected_scans_today' => ScanLog::whereDate('scanned_at', now()->toDateString())->where('result', 'REJECTED')->count(),
            ],
            'trend' => ['labels' => $labels, 'present' => $presentSeries, 'late' => $lateSeries, 'absent' => $absentSeries],
            'year_level_distribution' => $yearLevelDistribution,
            'year_level_performance' => $yearLevelPerformance,
            'hourly' => ['labels' => $hourLabels, 'values' => $hourValues],
            'recent_scans' => $recentScans,
            'devices' => $devices,
        ]);
    }
}
