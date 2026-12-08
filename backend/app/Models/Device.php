<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Device extends Model
{
    protected $fillable = ['device_code', 'name', 'location', 'api_key_hash', 'status', 'is_enabled', 'firmware_version', 'ip_address', 'last_seen_at'];
    protected $hidden = ['api_key_hash'];
    protected function casts(): array { return ['is_enabled' => 'boolean', 'last_seen_at' => 'datetime']; }
    public function commands(): HasMany { return $this->hasMany(DeviceCommand::class); }
    public function sessions(): HasMany { return $this->hasMany(AttendanceSession::class); }
}
