<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DeviceCommand extends Model
{
    protected $fillable = ['device_id', 'student_id', 'command_type', 'status', 'payload', 'result', 'expires_at', 'delivered_at', 'completed_at'];
    protected function casts(): array { return ['payload' => 'array', 'result' => 'array', 'expires_at' => 'datetime', 'delivered_at' => 'datetime', 'completed_at' => 'datetime']; }
    public function device(): BelongsTo { return $this->belongsTo(Device::class); }
    public function student(): BelongsTo { return $this->belongsTo(Student::class); }
}
