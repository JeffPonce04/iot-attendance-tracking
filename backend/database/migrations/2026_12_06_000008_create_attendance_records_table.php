<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('attendance_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('attendance_sessions')->restrictOnDelete();
            $table->foreignId('student_id')->constrained()->restrictOnDelete();
            $table->foreignId('rfid_card_id')->nullable()->constrained()->nullOnDelete();
            $table->enum('attendance_type', ['TIME_IN', 'TIME_OUT']);
            $table->timestamp('scanned_at')->nullable();
            $table->enum('status', ['PRESENT', 'LATE', 'RECORDED', 'ABSENT'])->default('PRESENT');
            $table->foreignId('device_id')->nullable()->constrained()->nullOnDelete();
            $table->string('scan_reference')->unique();
            $table->foreignId('corrected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('corrected_at')->nullable();
            $table->text('correction_reason')->nullable();
            $table->timestamps();
            $table->unique(['session_id', 'student_id', 'attendance_type'], 'one_attendance_event_per_session');
            $table->index(['scanned_at', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attendance_records');
    }
};
