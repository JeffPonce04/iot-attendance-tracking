<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AttendanceRecord extends Model
{
    protected $fillable = ['session_id', 'student_id', 'rfid_card_id', 'attendance_type', 'scanned_at', 'status', 'device_id', 'scan_reference', 'corrected_by', 'corrected_at', 'correction_reason'];
    protected function casts(): array { return ['scanned_at' => 'datetime', 'corrected_at' => 'datetime']; }
    public function session(): BelongsTo { return $this->belongsTo(AttendanceSession::class, 'session_id'); }
    public function student(): BelongsTo { return $this->belongsTo(Student::class); }
    public function rfidCard(): BelongsTo { return $this->belongsTo(RfidCard::class); }
    public function device(): BelongsTo { return $this->belongsTo(Device::class); }
}
