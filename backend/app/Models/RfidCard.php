<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RfidCard extends Model
{
    protected $fillable = ['student_id', 'uid', 'card_number', 'status', 'assigned_at', 'deactivated_at', 'replaced_by_card_id'];
    protected function casts(): array { return ['assigned_at' => 'datetime', 'deactivated_at' => 'datetime']; }
    public function student(): BelongsTo { return $this->belongsTo(Student::class); }
}
