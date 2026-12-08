<?php

namespace Database\Seeders;

use App\Models\AcademicYear;
use App\Models\Section;
use App\Models\Subject;
use App\Models\YearLevel;
use Illuminate\Database\Seeder;

class AcademicSetupSeeder extends Seeder
{
    public function run(): void
    {
        $academicYear = AcademicYear::firstOrCreate(
            ['name' => '2026-2027'],
            ['start_date' => '2026-08-01', 'end_date' => '2027-05-31', 'is_current' => true, 'status' => 'ACTIVE']
        );
        if (!$academicYear->is_current) {
            $academicYear->update(['is_current' => true]);
        }

        $levels = [
            ['code' => '1', 'name' => '1st Year', 'sort_order' => 1],
            ['code' => '2', 'name' => '2nd Year', 'sort_order' => 2],
            ['code' => '3', 'name' => '3rd Year', 'sort_order' => 3],
            ['code' => '4', 'name' => '4th Year', 'sort_order' => 4],
        ];

        $subjects = [
            '1' => [['code' => 'IT101', 'name' => 'Introduction to Computing'], ['code' => 'IT102', 'name' => 'Programming Fundamentals']],
            '2' => [['code' => 'IT201', 'name' => 'Data Structures'], ['code' => 'IT202', 'name' => 'Object-Oriented Programming']],
            '3' => [['code' => 'IT301', 'name' => 'Web Development'], ['code' => 'IT302', 'name' => 'Database Management']],
            '4' => [['code' => 'IT401', 'name' => 'Capstone Project'], ['code' => 'IT402', 'name' => 'Information Assurance']],
        ];

        foreach ($levels as $levelData) {
            $level = YearLevel::firstOrCreate(['code' => $levelData['code']], $levelData + ['status' => 'ACTIVE']);
            $section = Section::firstOrCreate([
                'academic_year_id' => $academicYear->id,
                'year_level_id' => $level->id,
                'name' => 'A',
            ], ['status' => 'ACTIVE']);

            foreach ($subjects[$level->code] as $subjectData) {
                Subject::firstOrCreate([
                    'academic_year_id' => $academicYear->id,
                    'section_id' => $section->id,
                    'code' => $subjectData['code'],
                ], [
                    'year_level_id' => $level->id,
                    'teacher_id' => null,
                    'name' => $subjectData['name'],
                    'units' => 3,
                    'status' => 'ACTIVE',
                ]);
            }
        }

        $this->command?->info('Academic year, year levels, sections, and starter subjects seeded to MySQL.');
    }
}
