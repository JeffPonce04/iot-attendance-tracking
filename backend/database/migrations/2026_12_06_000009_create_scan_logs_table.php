<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('scan_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('device_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('session_id')->nullable()->constrained('attendance_sessions')->nullOnDelete();
            $table->foreignId('student_id')->nullable()->constrained()->nullOnDelete();
            $table->string('uid', 32)->nullable();
            $table->string('scan_reference')->nullable()->unique();
            $table->enum('result', ['ACCEPTED', 'REJECTED', 'DUPLICATE', 'ERROR']);
            $table->string('reason')->nullable();
            $table->json('payload')->nullable();
            $table->timestamp('scanned_at')->useCurrent();
            $table->timestamps();
            $table->index(['scanned_at', 'result']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scan_logs');
    }
};
