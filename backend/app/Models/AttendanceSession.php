<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AttendanceSession extends Model
{
    protected $fillable = ['academic_year_id', 'year_level_id', 'section_id', 'subject_id', 'teacher_id', 'device_id', 'session_date', 'start_time', 'end_time', 'attendance_type', 'grace_period_minutes', 'status', 'activated_at', 'closed_at', 'created_by'];
    protected function casts(): array { return ['session_date' => 'date', 'activated_at' => 'datetime', 'closed_at' => 'datetime']; }
    public function academicYear(): BelongsTo { return $this->belongsTo(AcademicYear::class); }
    public function yearLevel(): BelongsTo { return $this->belongsTo(YearLevel::class); }
    public function section(): BelongsTo { return $this->belongsTo(Section::class); }
    public function subject(): BelongsTo { return $this->belongsTo(Subject::class); }
    public function teacher(): BelongsTo { return $this->belongsTo(Teacher::class); }
    public function device(): BelongsTo { return $this->belongsTo(Device::class); }
    public function records(): HasMany { return $this->hasMany(AttendanceRecord::class, 'session_id'); }
}
