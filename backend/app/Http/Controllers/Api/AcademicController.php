<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicYear;
use App\Models\YearLevel;
use App\Models\Section;
use App\Models\Subject;
use App\Models\Teacher;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AcademicController extends Controller
{
    public function data(Request $request)
    {
        $academicYears = AcademicYear::orderByDesc('is_current')->orderByDesc('name')->get();
        $yearLevels = YearLevel::orderBy('sort_order')->get();
        $sections = Section::with(['academicYear:id,name', 'yearLevel:id,name,code'])
            ->when($request->filled('academic_year_id'), fn($q) => $q->where('academic_year_id', $request->integer('academic_year_id')))
            ->when($request->filled('year_level_id'), fn($q) => $q->where('year_level_id', $request->integer('year_level_id')))
            ->orderBy('name')->get();
        $subjects = Subject::with(['section:id,name', 'yearLevel:id,name', 'teacher:id,full_name'])
            ->when($request->filled('section_id'), fn($q) => $q->where('section_id', $request->integer('section_id')))
            ->orderBy('name')->get();
        $teachers = Teacher::orderBy('full_name')->get();

        return response()->json(compact('academicYears', 'yearLevels', 'sections', 'subjects', 'teachers'));
    }

    public function storeAcademicYear(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:30', 'unique:academic_years,name'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'is_current' => ['sometimes', 'boolean'],
        ]);

        if (!empty($data['is_current'])) {
            AcademicYear::query()->update(['is_current' => false]);
        }
        return response()->json(['academicYear' => AcademicYear::create($data + ['status' => 'ACTIVE'])], 201);
    }

    public function updateAcademicYear(Request $request, AcademicYear $academicYear)
    {
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:30', Rule::unique('academic_years', 'name')->ignore($academicYear->id)],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'is_current' => ['sometimes', 'boolean'],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);
        if (($data['is_current'] ?? false) === true) {
            AcademicYear::where('id', '!=', $academicYear->id)->update(['is_current' => false]);
        }
        $academicYear->update($data);
        return response()->json(['academicYear' => $academicYear->fresh()]);
    }

    public function storeYearLevel(Request $request)
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:20', 'unique:year_levels,code'],
            'name' => ['required', 'string', 'max:80'],
            'sort_order' => ['required', 'integer', 'min:1', 'max:20'],
        ]);
        return response()->json(['yearLevel' => YearLevel::create($data + ['status' => 'ACTIVE'])], 201);
    }

    public function updateYearLevel(Request $request, YearLevel $yearLevel)
    {
        $data = $request->validate([
            'code' => ['sometimes', 'required', 'string', 'max:20', Rule::unique('year_levels', 'code')->ignore($yearLevel->id)],
            'name' => ['sometimes', 'required', 'string', 'max:80'],
            'sort_order' => ['sometimes', 'integer', 'min:1', 'max:20'],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);
        $yearLevel->update($data);
        return response()->json(['yearLevel' => $yearLevel->fresh()]);
    }

    public function storeSection(Request $request)
    {
        $data = $request->validate([
            'academic_year_id' => ['required', 'exists:academic_years,id'],
            'year_level_id' => ['required', 'exists:year_levels,id'],
            'name' => ['required', 'string', 'max:80', Rule::unique('sections', 'name')->where(fn($q) => $q->where('academic_year_id', $request->input('academic_year_id'))->where('year_level_id', $request->input('year_level_id')))],
        ]);
        $academicYear = AcademicYear::findOrFail($data['academic_year_id']);
        $yearLevel = YearLevel::findOrFail($data['year_level_id']);
        if ($academicYear->status !== 'ACTIVE' || $yearLevel->status !== 'ACTIVE') {
            return response()->json(['message' => 'Only active academic years and year levels can be assigned to a section.'], 422);
        }
        $section = Section::create($data + ['status' => 'ACTIVE']);
        return response()->json(['section' => $section->load(['academicYear', 'yearLevel'])], 201);
    }

    public function updateSection(Request $request, Section $section)
    {
        $data = $request->validate([
            'academic_year_id' => ['sometimes', 'required', 'exists:academic_years,id'],
            'year_level_id' => ['sometimes', 'required', 'exists:year_levels,id'],
            'name' => ['sometimes', 'required', 'string', 'max:80', Rule::unique('sections', 'name')->where(fn($q) => $q->where('academic_year_id', $request->input('academic_year_id', $section->academic_year_id))->where('year_level_id', $request->input('year_level_id', $section->year_level_id)))->ignore($section->id)],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);
        $academicYear = AcademicYear::findOrFail($data['academic_year_id'] ?? $section->academic_year_id);
        $yearLevel = YearLevel::findOrFail($data['year_level_id'] ?? $section->year_level_id);
        if (($data['status'] ?? $section->status) === 'ACTIVE' && ($academicYear->status !== 'ACTIVE' || $yearLevel->status !== 'ACTIVE')) {
            return response()->json(['message' => 'An active section must use an active academic year and year level.'], 422);
        }
        $section->update($data);
        return response()->json(['section' => $section->fresh()->load(['academicYear', 'yearLevel'])]);
    }

    public function storeSubject(Request $request)
    {
        $data = $request->validate([
            'academic_year_id' => ['required', 'exists:academic_years,id'],
            'year_level_id' => ['required', 'exists:year_levels,id'],
            'section_id' => ['required', 'exists:sections,id'],
            'teacher_id' => ['nullable', 'exists:teachers,id'],
            'code' => ['required', 'string', 'max:40', Rule::unique('subjects', 'code')->where(fn($q) => $q->where('academic_year_id', $request->input('academic_year_id'))->where('section_id', $request->input('section_id')))],
            'name' => ['required', 'string', 'max:150'],
            'units' => ['nullable', 'integer', 'min:0', 'max:20'],
        ]);
        $section = Section::findOrFail($data['section_id']);
        if ((int) $section->year_level_id !== (int) $data['year_level_id'] || (int) $section->academic_year_id !== (int) $data['academic_year_id'] || $section->status !== 'ACTIVE') {
            return response()->json(['message' => 'The selected section does not belong to the selected academic year and year level, or is inactive.'], 422);
        }
        $data['units'] = $data['units'] ?? 3;
        $subject = Subject::create($data + ['status' => 'ACTIVE']);
        return response()->json(['subject' => $subject->load(['section', 'yearLevel', 'teacher'])], 201);
    }

    public function updateSubject(Request $request, Subject $subject)
    {
        $data = $request->validate([
            'academic_year_id' => ['sometimes', 'required', 'exists:academic_years,id'],
            'year_level_id' => ['sometimes', 'required', 'exists:year_levels,id'],
            'section_id' => ['sometimes', 'required', 'exists:sections,id'],
            'teacher_id' => ['nullable', 'exists:teachers,id'],
            'code' => ['sometimes', 'required', 'string', 'max:40', Rule::unique('subjects', 'code')->where(fn($q) => $q->where('academic_year_id', $request->input('academic_year_id', $subject->academic_year_id))->where('section_id', $request->input('section_id', $subject->section_id)))->ignore($subject->id)],
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'units' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);
        $yearLevelId = $data['year_level_id'] ?? $subject->year_level_id;
        $academicYearId = $data['academic_year_id'] ?? $subject->academic_year_id;
        $sectionId = $data['section_id'] ?? $subject->section_id;
        $section = Section::findOrFail($sectionId);
        if ((int) $section->year_level_id !== (int) $yearLevelId || (int) $section->academic_year_id !== (int) $academicYearId ||
            (($data['status'] ?? $subject->status) === 'ACTIVE' && $section->status !== 'ACTIVE')) {
            return response()->json(['message' => 'The selected section does not belong to the selected academic year and year level, or is inactive.'], 422);
        }
        $subject->update($data);
        return response()->json(['subject' => $subject->fresh()->load(['section', 'yearLevel', 'teacher'])]);
    }

    public function storeTeacher(Request $request)
    {
        $data = $request->validate([
            'employee_no' => ['nullable', 'string', 'max:50', 'unique:teachers,employee_no'],
            'full_name' => ['required', 'string', 'max:150'],
            'email' => ['nullable', 'email', 'max:150', 'unique:teachers,email'],
        ]);
        return response()->json(['teacher' => Teacher::create($data + ['status' => 'ACTIVE'])], 201);
    }

    public function updateTeacher(Request $request, Teacher $teacher)
    {
        $data = $request->validate([
            'employee_no' => ['nullable', 'string', 'max:50', Rule::unique('teachers', 'employee_no')->ignore($teacher->id)],
            'full_name' => ['sometimes', 'required', 'string', 'max:150'],
            'email' => ['nullable', 'email', 'max:150', Rule::unique('teachers', 'email')->ignore($teacher->id)],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);
        $teacher->update($data);
        return response()->json(['teacher' => $teacher->fresh()]);
    }


    public function archiveAcademicYear(Request $request, AcademicYear $academicYear)
    {
        return $this->archiveModel($academicYear);
    }

    public function archiveYearLevel(Request $request, YearLevel $yearLevel)
    {
        return $this->archiveModel($yearLevel);
    }

    public function archiveSection(Request $request, Section $section)
    {
        return $this->archiveModel($section);
    }

    public function archiveSubject(Request $request, Subject $subject)
    {
        return $this->archiveModel($subject);
    }

    public function archiveTeacher(Request $request, Teacher $teacher)
    {
        return $this->archiveModel($teacher);
    }

    private function archiveModel($model)
    {
        if ($model instanceof AcademicYear) {
            Section::where('academic_year_id', $model->id)->update(['status' => 'INACTIVE']);
            Subject::where('academic_year_id', $model->id)->update(['status' => 'INACTIVE']);
        } elseif ($model instanceof YearLevel) {
            Section::where('year_level_id', $model->id)->update(['status' => 'INACTIVE']);
            Subject::where('year_level_id', $model->id)->update(['status' => 'INACTIVE']);
        } elseif ($model instanceof Section) {
            Subject::where('section_id', $model->id)->update(['status' => 'INACTIVE']);
        }

        $model->update($model instanceof AcademicYear
            ? ['status' => 'INACTIVE', 'is_current' => false]
            : ['status' => 'INACTIVE']);
        return response()->json(['message' => 'Record archived. Related academic choices were deactivated where applicable; student and attendance history is retained.']);
    }

}
