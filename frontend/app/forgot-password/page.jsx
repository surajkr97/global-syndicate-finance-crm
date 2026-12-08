'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '../../services/api';
import brand from '../../lib/brand.cjs';
import { PublicPage, Sheet, FormField } from '../../components/public/PublicParts';

export default function ForgotPasswordPage() {
    const router = useRouter();
    const [step, setStep] = useState('email'); // 'email', 'otp', 'success'
    const [email, setEmail] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');

    const handleRequestCode = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await api.post('/auth/forgot-password', { email });
            setMessage(res.data.message);
            setStep('otp');
        } catch (err) {
            setError(err.response?.data?.detail || 'We could not send the code. Check the email address and try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        setError('');

        if (newPassword.length < 8) {
            setError('Password must be at least 8 characters');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('Passwords do not match');
            return;
        }

        setLoading(true);
        try {
            await api.post('/auth/reset-password', {
                email,
                otp_code: otpCode,
                new_password: newPassword,
            });
            setStep('success');
        } catch (err) {
            setError(err.response?.data?.detail || 'The code is wrong or has expired. Request a new code and try again.');
        } finally {
            setLoading(false);
        }
    };

    if (step === 'success') {
        return (
            <PublicPage width="max-w-md" label="Reset password">
                <Sheet className="p-6 sm:p-8">
                    <h1 className="text-xl font-semibold text-primary">Password changed</h1>
                    <p className="mt-2 text-sm text-secondary">Sign in with your email and the new password.</p>
                    <Link href="/login" className="btn btn-primary w-full mt-6">Go to sign in</Link>
                </Sheet>
            </PublicPage>
        );
    }

    return (
        <PublicPage width="max-w-md" label="Reset password">
            <Sheet className="p-6 sm:p-8">
                <div>
                    <div className="mb-6">
                        <h1 className="text-xl font-semibold text-primary">
                            {step === 'email' ? 'Forgot your password?' : 'Set a new password'}
                        </h1>
                        <p className="mt-1 text-sm text-secondary">
                            {step === 'email'
                                ? 'Enter your work email. We will send a 6-digit code.'
                                : 'Enter the 6-digit code from your email and choose a new password.'}
                        </p>
                    </div>

                    {error && (
                        <p role="alert" className="mb-5 text-sm text-error">{error}</p>
                    )}

                    {message && step === 'otp' && (
                        <p role="status" className="mb-5 text-sm text-secondary">{message}</p>
                    )}

                    {step === 'email' ? (
                        <form onSubmit={handleRequestCode} className="space-y-5">
                            <div>
                                <label htmlFor="email" className="block text-[13px] font-medium text-primary mb-1">
                                    Email
                                </label>
                                <input
                                    id="email"
                                    type="email"
                                    required
                                    className="input"
                                    placeholder="name@company.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={loading}
                                className="btn btn-primary w-full disabled:opacity-50"
                            >
                                {loading ? 'Sending...' : 'Send code'}
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleResetPassword} className="space-y-5">
                            <div>
                                <label htmlFor="otp" className="block text-[13px] font-medium text-primary mb-1">
                                    Code from email
                                </label>
                                <input
                                    id="otp"
                                    type="text"
                                    required
                                    maxLength={6}
                                    className="input text-center text-lg tabular-nums"
                                    placeholder="000000"
                                    value={otpCode}
                                    onChange={(e) => setOtpCode(e.target.value)}
                                />
                            </div>
                            <div>
                                <label htmlFor="newPassword" className="block text-[13px] font-medium text-primary mb-1">
                                    New password
                                </label>
                                <div className="relative">
                                    <input
                                        id="newPassword"
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        minLength={8}
                                        className="input"
                                        placeholder="At least 8 characters"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-accent"
                                    >
                                        {showPassword ? 'Hide' : 'Show'}
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label htmlFor="confirmPassword" className="block text-[13px] font-medium text-primary mb-1">
                                    Confirm new password
                                </label>
                                <input
                                    id="confirmPassword"
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    minLength={8}
                                    className="input"
                                    placeholder="Re-enter password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={loading}
                                className="btn btn-primary w-full disabled:opacity-50"
                            >
                                {loading ? 'Saving...' : 'Save new password'}
                            </button>
                        </form>
                    )}

                    <div className="mt-6 text-sm">
                        <Link href="/login" className="font-medium text-accent hover:underline">Back to sign in</Link>
                        <span className="text-muted"> to {brand.productName}</span>
                    </div>
                </div>
            </Sheet>
        </PublicPage>
    );
}
