<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Teacher extends Model
{
    protected $fillable = ['employee_no', 'full_name', 'email', 'status'];
    public function subjects(): HasMany { return $this->hasMany(Subject::class); }
}
