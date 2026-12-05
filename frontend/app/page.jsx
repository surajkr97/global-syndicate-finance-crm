'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';

const ROLE_DASHBOARDS = {
    sales: '/sales/dashboard',
    manager: '/manager/dashboard',
    md: '/md/dashboard',
    purchase: '/purchase/dashboard',
    admin: '/admin/dashboard',
};

export default function Home() {
    const { user, loading, logout } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (loading) return;
        if (user) {
            router.replace(ROLE_DASHBOARDS[user.role] || '/sales/dashboard');
        } else {
            // No session behind the cookie: clear it so the login page is not bounced back here.
            logout();
        }
    }, [user, loading, router, logout]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-page">
            <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
        </div>
    );
}
