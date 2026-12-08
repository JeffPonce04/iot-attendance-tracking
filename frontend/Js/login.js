(function () {
    'use strict';

    function showError(inputId, errorId, message) {
        const input = document.getElementById(inputId);
        const error = document.getElementById(errorId);
        if (input) input.classList.add('invalid');
        if (error) {
            if (message) error.textContent = message;
            error.style.display = 'block';
        }
    }

    function clearError(inputId, errorId) {
        document.getElementById(inputId)?.classList.remove('invalid');
        const error = document.getElementById(errorId);
        if (error) error.style.display = 'none';
    }

    window.togglePassword = function () {
        const input = document.getElementById('password');
        const icon = document.getElementById('eye-icon');
        if (!input || !icon) return;
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        icon.className = visible ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    };

    window.openForgotModal = function (event) {
        event?.preventDefault();
        document.getElementById('forgotPasswordModal')?.classList.add('active');
    };

    window.closeForgotModal = function () {
        document.getElementById('forgotPasswordModal')?.classList.remove('active');
    };

    window.sendOTP = async function (event) {
        event?.preventDefault();
        const email = document.getElementById('resetEmail')?.value.trim() || '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showError('resetEmail', 'resetEmailError', 'Enter a valid registered email address.');
            return;
        }
        clearError('resetEmail', 'resetEmailError');
        const button = event?.target?.closest('button') || document.querySelector('#step-1 .btn-submit');
        const original = button?.innerHTML;
        if (button) { button.disabled = true; button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sending link...'; }
        try {
            const result = await window.apiRequest('/auth/forgot-password', { method: 'POST', body: { email } });
            const status = document.getElementById('resetLinkMessage');
            if (status) status.textContent = result.message || 'If the account is registered, a password reset link has been sent.';
            else window.alert(result.message || 'Password reset link requested.');
        } catch (error) {
            showError('resetEmail', 'resetEmailError', error.message);
        } finally {
            if (button) { button.disabled = false; button.innerHTML = original; }
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        const form = document.getElementById('loginForm');
        if (!form) return;

        form.addEventListener('submit', async event => {
            event.preventDefault();
            const identifier = document.getElementById('email')?.value.trim() || '';
            const password = document.getElementById('password')?.value || '';
            const button = form.querySelector('.btn-submit');
            let valid = true;

            if (!identifier || identifier.length > 190) {
                showError('email', 'emailError', 'Enter your School ID or registered email address.');
                valid = false;
            } else clearError('email', 'emailError');

            if (!password) {
                showError('password', 'passwordError', 'Password is required.');
                valid = false;
            } else clearError('password', 'passwordError');
            if (!valid) return;

            const original = button?.innerHTML;
            if (button) { button.disabled = true; button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Authenticating...</span>'; }
            try {
                const result = await window.apiRequest('/auth/login', {
                    method: 'POST',
                    body: { login: identifier, password }
                });
                window.RFID_AUTH.save(result.token, result.user);
                window.location.href = 'dashboard.html';
            } catch (error) {
                showError('password', 'passwordError', error.message || 'Unable to sign in.');
                form.style.animation = 'shake 0.4s ease-in-out';
                setTimeout(() => { form.style.animation = ''; }, 400);
            } finally {
                if (button) { button.disabled = false; button.innerHTML = original; }
            }
        });

        const emailInput = document.getElementById('email');
        const passwordInput = document.getElementById('password');
        emailInput?.addEventListener('input', () => clearError('email', 'emailError'));
        passwordInput?.addEventListener('input', () => clearError('password', 'passwordError'));
    });
})();
