'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';
import { Settings, LogOut, User, Menu } from 'lucide-react';
import { useT } from '../contexts/LocaleContext';
import ThemeToggle from './ThemeToggle';
import FunThemeSwitcher from './themes/FunThemeSwitcher';
import SearchDropdown from './SearchDropdown';
import NotificationDropdown from './NotificationDropdown';
import TeamSwitcher from './TeamSwitcher';
import { breadcrumbFor } from './Sidebar';

const ROLE_LABEL = {
    md: 'Managing Director',
    purchase: 'Purchase',
    manager: 'Manager',
    admin: 'Admin',
    sales: 'Sales',
};

export default function TopBar({ onOpenMenu }) {
    const t = useT();
    const { user, logout } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const displayName = user?.fullName || user?.full_name || 'Account';
    const initials = displayName.charAt(0).toUpperCase();
    const roleKey = typeof user?.role === 'string' ? user.role.toLowerCase() : '';
    const roleLabel = ROLE_LABEL[roleKey] || (roleKey ? roleKey.charAt(0).toUpperCase() + roleKey.slice(1) : null);

    const crumbs = breadcrumbFor(roleKey, pathname);

    const handleLogout = () => {
        logout();
        router.push('/login');
    };

    const settingsHref =
        roleKey === 'sales' ? '/sales/settings'
            : roleKey === 'manager' ? '/manager/settings'
                : '/settings';

    return (
        <header className="top-bar sticky top-0 z-40 h-12 flex items-center gap-2 border-b border-border bg-surface/90 backdrop-blur-md px-3 sm:px-4">
            <button
                type="button"
                onClick={onOpenMenu}
                aria-label={t('Open menu')}
                className="lg:hidden h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-md text-secondary hover:bg-surface-elevated hover:text-primary"
            >
                <Menu size={16} aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden sm:flex min-w-0 items-center gap-1.5 text-[13px]">
                {crumbs.map((crumb, i) => (
                    <Fragment key={crumb.href}>
                        {i > 0 && <span className="text-muted/50" aria-hidden="true">/</span>}
                        {i === crumbs.length - 1 ? (
                            <span className="truncate font-medium text-primary" aria-current="page">{crumb.raw ? crumb.label : t(crumb.label)}</span>
                        ) : (
                            <Link href={crumb.href} className="truncate text-muted hover:text-primary transition-colors">{t(crumb.label)}</Link>
                        )}
                    </Fragment>
                ))}
            </nav>

            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-1.5">
                {roleKey !== 'admin' && <SearchDropdown />}
                <TeamSwitcher className="hidden md:block" />
                <ThemeToggle className="shrink-0 !border-none !bg-transparent hover:!bg-surface-elevated" />
                <FunThemeSwitcher />
                <NotificationDropdown />
                <button
                    onClick={() => router.push(settingsHref)}
                    className="hidden sm:inline-flex h-8 w-8 shrink-0 items-center justify-center text-secondary hover:text-primary hover:bg-surface-elevated rounded-md transition-colors"
                    aria-label="Settings"
                >
                    <Settings size={16} />
                </button>

                <div className="relative shrink-0">
                    <button
                        onClick={() => setDropdownOpen(!dropdownOpen)}
                        aria-haspopup="menu"
                        aria-expanded={dropdownOpen}
                        className="flex items-center gap-2 pl-1 pr-1.5 py-1 rounded-md hover:bg-surface-elevated transition-colors text-left"
                    >
                        <div className="w-7 h-7 bg-accent text-white rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 shadow-sm">
                            {initials}
                        </div>
                        <span className="hidden sm:flex flex-col min-w-0 max-w-[8rem] leading-tight">
                            <span className="text-[13px] font-medium text-primary truncate">
                                {displayName}
                            </span>
                            {roleLabel && (
                                <span className="text-[11px] text-muted truncate">
                                    {roleLabel}
                                </span>
                            )}
                        </span>
                    </button>

                    {dropdownOpen && (
                        <>
                            <div
                                className="fixed inset-0 z-10"
                                onClick={() => setDropdownOpen(false)}
                            />
                            <div className="absolute right-0 mt-1.5 w-56 bg-surface border border-border rounded-lg shadow-pop z-20 overflow-hidden p-1">
                                <div className="px-2 py-2 mb-1 border-b border-border">
                                    <p className="text-[13px] font-medium text-primary truncate">{displayName}</p>
                                    {roleLabel && (
                                        <p className="text-xs text-muted truncate">{roleLabel}</p>
                                    )}
                                    <p className="text-xs text-muted truncate">{user?.email}</p>
                                </div>
                                <div role="menu">
                                    <button
                                        onClick={() => {
                                            router.push('/profile');
                                            setDropdownOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2 px-2 py-2 rounded-md text-[13px] text-secondary hover:bg-surface-elevated"
                                    >
                                        <User size={15} className="text-muted" />
                                        Profile
                                    </button>
                                    <button
                                        onClick={() => {
                                            router.push(settingsHref);
                                            setDropdownOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2 px-2 py-2 rounded-md text-[13px] text-secondary hover:bg-surface-elevated"
                                    >
                                        <Settings size={15} className="text-muted" />
                                        Settings
                                    </button>
                                    <button
                                        onClick={() => {
                                            router.push('/settings/telephony');
                                            setDropdownOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2 px-2 py-2 rounded-md text-[13px] text-secondary hover:bg-surface-elevated"
                                    >
                                        Softphone
                                    </button>
                                    <button
                                        onClick={handleLogout}
                                        className="w-full flex items-center gap-2 px-2 py-2 rounded-md text-[13px] text-error hover:bg-surface-elevated"
                                    >
                                        <LogOut size={15} />
                                        Sign out
                                    </button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
}
