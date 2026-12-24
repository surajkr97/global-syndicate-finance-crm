'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import FunThemeBackdrop from './themes/FunThemeBackdrop';
import Sidebar from './Sidebar';
import TopBar from './TopBar';

export default function Layout({ children }) {
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const pathname = usePathname();
    const { user } = useAuth();
    const { funTheme, setFunThemeUser } = useTheme();
    const role = typeof user?.role === 'string' ? user.role.toLowerCase() : '';

    useEffect(() => {
        if (window.matchMedia('(max-width: 1023px)').matches) setSidebarOpen(false);
    }, [pathname]);
    const isPublic = ['/', '/login'].includes(pathname)
        || pathname.startsWith('/admin')
        || pathname === '/f'
        || pathname.startsWith('/f/')
        || pathname === '/w'
        || pathname.startsWith('/w/')
        || pathname === '/p'
        || pathname.startsWith('/p/')
        || pathname === '/book'
        || pathname.startsWith('/book/')
        || pathname === '/privacy'
        || (pathname === '/settings/security' && !user);

    useEffect(() => {
        setFunThemeUser(user?.id ?? null, role === 'manager' && !isPublic);
    }, [setFunThemeUser, user?.id, role, isPublic]);

    if (isPublic) {
        return <>{children}</>;
    }

    return (
        <div className="app-desk min-h-screen flex text-primary">
            {funTheme && <FunThemeBackdrop theme={funTheme} />}
            <Sidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />
            <div className={`flex-1 flex flex-col min-w-0 transition-[margin] duration-200 ${sidebarOpen ? 'lg:ml-60' : 'lg:ml-16'}`}>
                {user?.is_sandbox && (
                    <div className="bg-brass-subtle text-warning border-b border-border text-center text-[13px] font-medium py-1.5 px-4">
                        Sandbox — changes do not affect production.
                    </div>
                )}
                <TopBar onOpenMenu={() => setSidebarOpen(true)} />
                <main className="flex-1 overflow-hidden">
                    <div key={pathname} className="h-full min-h-0 overflow-hidden">
                        {children}
                    </div>
                </main>
            </div>
        </div>
    );
}
