'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import api from '../../../services/api';
import { PublicPage, Sheet } from '../../../components/public/PublicParts';

export default function AcceptInvitePage() {
    const router = useRouter();
    const params = useParams();
    const token = params.token;
    const hasAttempted = useRef(false);

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [accepted, setAccepted] = useState(false);
    const [alreadyAccepted, setAlreadyAccepted] = useState(false);

    useEffect(() => {
        if (!token || hasAttempted.current) return;
        hasAttempted.current = true;

        const acceptInvite = async () => {
            try {
                const response = await api.post(`/auth/accept-invite/${token}`, {
                    password: '',
                });

                const { user } = response.data;
                // Auth cookie is set by the backend. No need for localStorage.
                setAccepted(true);
                setLoading(false);

                setTimeout(() => {
                    const routes = {
                        sales: '/sales/dashboard',
                        manager: '/manager/dashboard',
                        md: '/md/dashboard',
                        purchase: '/purchase/dashboard',
                        admin: '/admin/dashboard',
                    };
                    router.push(routes[user?.role] || '/sales/dashboard');
                }, 2000);
            } catch (err) {
                const detail = err.response?.data?.detail;
                const msg = typeof detail === 'object' ? JSON.stringify(detail) : (detail || 'Failed to accept invite.');

                if (msg.includes('already been accepted') || msg.includes('already exists')) {
                    setAlreadyAccepted(true);
                    setLoading(false);
                } else {
                    setError(msg);
                    setLoading(false);
                }
            }
        };

        acceptInvite();
    }, [token, router]);

    const wrap = (children) => (
        <PublicPage width="max-w-md" label="Invitation">
            <Sheet className="p-6 sm:p-8">{children}</Sheet>
        </PublicPage>
    );

    if (loading) {
        return wrap(
            <div role="status">
                <h1 className="text-xl font-semibold text-primary">Setting up your account</h1>
                <p className="mt-2 text-sm text-secondary">This takes a few seconds.</p>
            </div>
        );
    }

    if (accepted) {
        return wrap(
            <div role="status">
                <h1 className="text-xl font-semibold text-primary">Your account is ready</h1>
                <p className="mt-2 text-sm text-secondary">Taking you to your dashboard.</p>
            </div>
        );
    }

    if (alreadyAccepted) {
        return wrap(
            <>
                <h1 className="text-xl font-semibold text-primary">Invitation already used</h1>
                <p className="mt-2 text-sm text-secondary">
                    Your account exists. Sign in with your email and the password you received with the invitation.
                </p>
                <Link href="/login" className="btn btn-primary w-full mt-6">Go to sign in</Link>
            </>
        );
    }

    return wrap(
        <>
            <h1 className="text-xl font-semibold text-primary">We could not open this invitation</h1>
            {error && <p role="alert" className="mt-2 text-sm text-error">{error}</p>}
            <p className="mt-2 text-sm text-secondary">Ask your administrator to send a new invitation, or sign in if you already have an account.</p>
            <Link href="/login" className="btn btn-secondary w-full mt-6">Go to sign in</Link>
        </>
    );
}
