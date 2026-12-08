<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Auth\Events\PasswordReset;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'login' => ['required_without:email', 'string', 'max:190'],
            'email' => ['required_without:login', 'string', 'max:190'],
            'password' => ['required', 'string'],
        ]);

        // The original OCC login screen asks for a School ID. Store School-ID
        // accounts using the reserved local email form {school_id}@rfid.local
        // while still allowing administrator accounts to sign in by email.
        $identifier = trim((string) ($data['login'] ?? $data['email'] ?? ''));
        $email = str_contains($identifier, '@')
            ? strtolower($identifier)
            : strtolower($identifier).'@rfid.local';

        $user = \App\Models\User::where('email', $email)->first();

        if (!$user || !$user->is_active || !Hash::check($data['password'], $user->password)) {
            return response()->json(['message' => 'The School ID/email or password is incorrect, or this account is inactive.'], 422);
        }

        $user->tokens()->delete();
        $token = $user->createToken('rfid-admin-web')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $user->only(['id', 'name', 'email', 'role']),
        ]);
    }

    public function me(Request $request)
    {
        return response()->json(['user' => $request->user()->only(['id', 'name', 'email', 'role'])]);
    }


    public function updateProfile(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['sometimes', 'required', 'email', 'max:150', \Illuminate\Validation\Rule::unique('users', 'email')->ignore($user->id)],
            'current_password' => ['required_with:password', 'string'],
            'password' => ['sometimes', 'required', 'string', 'min:12', 'confirmed'],
        ]);

        if (isset($data['password']) && !Hash::check($data['current_password'] ?? '', $user->password)) {
            return response()->json(['message' => 'Current password is incorrect.'], 422);
        }

        $user->fill(collect($data)->except(['current_password', 'password'])->all());
        if (isset($data['password'])) {
            $user->password = Hash::make($data['password']);
            $user->tokens()->delete();
        }
        $user->save();

        return response()->json(['message' => 'Profile updated.', 'user' => $user->only(['id', 'name', 'email', 'role'])]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();
        return response()->json(['message' => 'Signed out successfully.']);
    }

    public function forgotPassword(Request $request)
    {
        $request->validate(['email' => ['required', 'email']]);
        $status = Password::sendResetLink($request->only('email'));

        return $status === Password::RESET_LINK_SENT
            ? response()->json(['message' => __($status)])
            : response()->json(['message' => __($status)], 422);
    }

    public function resetPassword(Request $request)
    {
        $data = $request->validate([
            'token' => ['required'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:12', 'confirmed'],
        ]);

        $status = Password::reset(
            $data,
            function ($user, $password) {
                $user->forceFill(['password' => Hash::make($password), 'remember_token' => Str::random(60)])->save();
                $user->tokens()->delete();
                event(new PasswordReset($user));
            }
        );

        return $status === Password::PASSWORD_RESET
            ? response()->json(['message' => __($status)])
            : response()->json(['message' => __($status)], 422);
    }
}
