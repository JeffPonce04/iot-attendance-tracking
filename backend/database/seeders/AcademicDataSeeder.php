<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class AcademicDataSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {

            // ==========================================
            // 1. CREATE ACADEMIC YEAR
            // ==========================================

            $year = now()->month >= 6
                ? now()->year
                : now()->year - 1;

            $academicYearName = $year . '-' . ($year + 1);

            DB::table('academic_years')
                ->where('is_current', true)
                ->update([
                    'is_current' => false,
                    'updated_at' => now(),
                ]);

            DB::table('academic_years')->updateOrInsert(
                ['name' => $academicYearName],
                [
                    'start_date' => $year . '-06-01',
                    'end_date' => ($year + 1) . '-05-31',
                    'is_current' => true,
                    'status' => 'ACTIVE',
                    'updated_at' => now(),
                    'created_at' => now(),
                ]
            );

            $academicYearId = DB::table('academic_years')
                ->where('name', $academicYearName)
                ->value('id');

            // ==========================================
            // 2. CREATE YEAR LEVELS
            // ==========================================

            $yearLevels = [
                1 => '1st Year',
                2 => '2nd Year',
                3 => '3rd Year',
                4 => '4th Year',
            ];

            $yearLevelIds = [];

            foreach ($yearLevels as $number => $name) {

                DB::table('year_levels')->updateOrInsert(
                    ['code' => (string) $number],
                    [
                        'name' => $name,
                        'sort_order' => $number,
                        'status' => 'ACTIVE',
                        'updated_at' => now(),
                        'created_at' => now(),
                    ]
                );

                $yearLevelIds[$number] = DB::table('year_levels')
                    ->where('code', (string) $number)
                    ->value('id');
            }

            // ==========================================
            // 3. SUBJECTS PER YEAR LEVEL
            // ==========================================

            $subjects = [

                1 => [
                    ['code' => 'IT101', 'name' => 'Introduction to Computing', 'units' => 3],
                    ['code' => 'IT102', 'name' => 'Computer Programming 1', 'units' => 3],
                    ['code' => 'IT103', 'name' => 'Computer Programming 2', 'units' => 3],
                    ['code' => 'IT104', 'name' => 'Discrete Mathematics', 'units' => 3],
                    ['code' => 'IT105', 'name' => 'Fundamentals of Information Systems', 'units' => 3],
                ],

                2 => [
                    ['code' => 'IT201', 'name' => 'Data Structures and Algorithms', 'units' => 3],
                    ['code' => 'IT202', 'name' => 'Object-Oriented Programming', 'units' => 3],
                    ['code' => 'IT203', 'name' => 'Database Management Systems', 'units' => 3],
                    ['code' => 'IT204', 'name' => 'Networking 1', 'units' => 3],
                    ['code' => 'IT205', 'name' => 'Web Development', 'units' => 3],
                ],

                3 => [
                    ['code' => 'IT301', 'name' => 'Systems Analysis and Design', 'units' => 3],
                    ['code' => 'IT302', 'name' => 'Software Engineering', 'units' => 3],
                    ['code' => 'IT303', 'name' => 'Networking 2', 'units' => 3],
                    ['code' => 'IT304', 'name' => 'Information Assurance and Security', 'units' => 3],
                    ['code' => 'IT305', 'name' => 'Mobile Application Development', 'units' => 3],
                ],

                4 => [
                    ['code' => 'IT401', 'name' => 'Capstone Project 1', 'units' => 3],
                    ['code' => 'IT402', 'name' => 'Capstone Project 2', 'units' => 3],
                    ['code' => 'IT403', 'name' => 'IT Project Management', 'units' => 3],
                    ['code' => 'IT404', 'name' => 'System Integration and Architecture', 'units' => 3],
                    ['code' => 'IT405', 'name' => 'Practicum / Internship', 'units' => 6],
                ],
            ];

            // ==========================================
            // 4. SAMPLE STUDENT NAMES
            // ==========================================

            $firstNames = [
                'John', 'Maria', 'James', 'Angela', 'Mark',
                'Sophia', 'Michael', 'Andrea', 'Daniel', 'Nicole',
                'Joshua', 'Christine', 'Christian', 'Jasmine', 'Gabriel',
                'Patricia', 'Nathan', 'Michelle', 'Ryan', 'Hannah',
                'Kevin', 'Camille', 'Adrian', 'Stephanie', 'Matthew',
            ];

            $lastNames = [
                'Santos', 'Reyes', 'Cruz', 'Garcia', 'Mendoza',
                'Ramos', 'Flores', 'Gonzales', 'Bautista', 'Aquino',
                'Castillo', 'Rivera', 'Torres', 'Villanueva', 'Fernandez',
                'Dela Cruz', 'Morales', 'Navarro', 'Perez', 'Domingo',
                'Sanchez', 'Lim', 'Tan', 'Diaz', 'Mercado',
            ];

            // ==========================================
            // 5. CREATE SECTIONS, SUBJECTS AND STUDENTS
            // ==========================================

            $sectionLetters = ['A', 'B', 'C', 'D'];

            $totalStudents = 0;
            $totalSubjects = 0;
            $totalEnrollments = 0;

            foreach ($yearLevels as $yearNumber => $yearName) {

                foreach ($sectionLetters as $letter) {

                    $sectionName = "BSIT {$yearNumber}{$letter}";

                    // ==================================
                    // CREATE SECTION
                    // ==================================

                    DB::table('sections')->updateOrInsert(
                        [
                            'academic_year_id' => $academicYearId,
                            'year_level_id' => $yearLevelIds[$yearNumber],
                            'name' => $sectionName,
                        ],
                        [
                            'status' => 'ACTIVE',
                            'updated_at' => now(),
                            'created_at' => now(),
                        ]
                    );

                    $sectionId = DB::table('sections')
                        ->where('academic_year_id', $academicYearId)
                        ->where('year_level_id', $yearLevelIds[$yearNumber])
                        ->where('name', $sectionName)
                        ->value('id');

                    // ==================================
                    // CREATE SUBJECTS
                    // ==================================

                    foreach ($subjects[$yearNumber] as $subject) {

                        DB::table('subjects')->updateOrInsert(
                            [
                                'academic_year_id' => $academicYearId,
                                'section_id' => $sectionId,
                                'code' => $subject['code'],
                            ],
                            [
                                'year_level_id' => $yearLevelIds[$yearNumber],
                                'teacher_id' => null,
                                'name' => $subject['name'],
                                'units' => $subject['units'],
                                'status' => 'ACTIVE',
                                'updated_at' => now(),
                                'created_at' => now(),
                            ]
                        );

                        $totalSubjects++;
                    }

                    // ==================================
                    // GET SECTION SUBJECT IDS
                    // ==================================

                    $subjectIds = DB::table('subjects')
                        ->where('academic_year_id', $academicYearId)
                        ->where('section_id', $sectionId)
                        ->where('status', 'ACTIVE')
                        ->pluck('id');

                    // ==================================
                    // CREATE 25 STUDENTS
                    // ==================================

                    for ($i = 0; $i < 25; $i++) {

                        $studentNumber = str_pad(
                            $i + 1,
                            3,
                            '0',
                            STR_PAD_LEFT
                        );

                        $studentId = "BSIT-{$yearNumber}{$letter}-{$studentNumber}";

                        $fullName = $firstNames[$i] . ' ' . $lastNames[$i];

                        DB::table('students')->updateOrInsert(
                            [
                                'student_id' => $studentId,
                            ],
                            [
                                'full_name' => $fullName,
                                'gender' => $i % 2 === 0 ? 'Male' : 'Female',
                                'year_level_id' => $yearLevelIds[$yearNumber],
                                'section_id' => $sectionId,
                                'enrollment_status' => 'ACTIVE',
                                'registered_at' => now()->toDateString(),
                                'deleted_at' => null,
                                'updated_at' => now(),
                                'created_at' => now(),
                            ]
                        );

                        // Get student database ID.
                        $studentDatabaseId = DB::table('students')
                            ->where('student_id', $studentId)
                            ->value('id');

                        // ==================================
                        // ENROLL STUDENT IN ALL SUBJECTS
                        // ==================================

                        foreach ($subjectIds as $subjectId) {

                            DB::table('student_subject')->insertOrIgnore([
                                'student_id' => $studentDatabaseId,
                                'subject_id' => $subjectId,
                                'created_at' => now(),
                                'updated_at' => now(),
                            ]);

                            $totalEnrollments++;
                        }

                        $totalStudents++;
                    }

                    $this->command?->info(
                        "{$sectionName}: 25 students, 5 subjects, enrolled successfully."
                    );
                }
            }

            // ==========================================
            // 6. SUMMARY
            // ==========================================

            $this->command?->newLine();
            $this->command?->info('======================================');
            $this->command?->info('BSIT ACADEMIC DATA SEEDED SUCCESSFULLY!');
            $this->command?->info('======================================');
            $this->command?->info('Academic Year: ' . $academicYearName);
            $this->command?->info('Year Levels: 4');
            $this->command?->info('Sections: 16');
            $this->command?->info('Students: ' . $totalStudents);
            $this->command?->info('Subjects: ' . $totalSubjects);
            $this->command?->info('Enrollments processed: ' . $totalEnrollments);
            $this->command?->info('======================================');

        });
    }
}
