<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('rfid_cards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained()->restrictOnDelete();
            $table->string('uid', 32)->unique();
            $table->string('card_number')->nullable();
            $table->enum('status', ['ACTIVE', 'INACTIVE', 'LOST', 'REPLACED'])->default('ACTIVE');
            $table->timestamp('assigned_at')->nullable();
            $table->timestamp('deactivated_at')->nullable();
            $table->foreignId('replaced_by_card_id')->nullable()->constrained('rfid_cards')->nullOnDelete();
            $table->timestamps();
            $table->index(['student_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rfid_cards');
    }
};
