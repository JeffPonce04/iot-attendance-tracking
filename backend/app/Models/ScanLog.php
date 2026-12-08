<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ScanLog extends Model
{
    protected $fillable = ['device_id', 'session_id', 'student_id', 'uid', 'scan_reference', 'result', 'reason', 'payload', 'scanned_at'];
    protected function casts(): array { return ['payload' => 'array', 'scanned_at' => 'datetime']; }
    public function device(): BelongsTo { return $this->belongsTo(Device::class); }
    public function session(): BelongsTo { return $this->belongsTo(AttendanceSession::class, 'session_id'); }
    public function student(): BelongsTo { return $this->belongsTo(Student::class); }
}
