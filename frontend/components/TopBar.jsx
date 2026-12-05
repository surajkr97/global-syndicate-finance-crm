'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';
import { Settings, LogOut, ChevronDown, User, Menu } from 'lucide-react';
import { useT } from '../contexts/LocaleContext';
import ThemeToggle from './ThemeToggle';
import SearchDropdown from './SearchDropdown';
import NotificationDropdown from './NotificationDropdown';
import TeamSwitcher from './TeamSwitcher';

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
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const displayName = user?.fullName || user?.full_name || 'Account';
    const initials = displayName.charAt(0).toUpperCase();
    const roleKey = typeof user?.role === 'string' ? user.role.toLowerCase() : '';
    const roleLabel = ROLE_LABEL[roleKey] || (roleKey ? roleKey.charAt(0).toUpperCase() + roleKey.slice(1) : null);

    const handleLogout = () => {
        logout();
        router.push('/login');
    };

    const settingsHref =
        roleKey === 'sales' ? '/sales/settings'
            : roleKey === 'manager' ? '/manager/settings'
                : '/settings';

    return (
        <header className="relative z-40 bg-surface border-b border-border h-16 flex items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                    type="button"
                    onClick={onOpenMenu}
                    aria-label={t('Open menu')}
                    className="lg:hidden -ml-1 h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-md text-secondary hover:bg-surface-elevated hover:text-primary"
                >
                    <Menu size={20} aria-hidden="true" />
                </button>
                {roleKey !== 'admin' && <SearchDropdown />}
            </div>

            <div className="flex items-center gap-1 shrink-0">
                <TeamSwitcher className="hidden md:block mr-2" />
                <ThemeToggle className="!border-none !bg-transparent hover:!bg-surface-elevated h-9 w-9" />
                <NotificationDropdown />
                <button
                    onClick={() => router.push(settingsHref)}
                    className="p-2 text-secondary hover:text-primary hover:bg-surface-elevated rounded-md transition-colors"
                    aria-label="Settings"
                >
                    <Settings size={17} />
                </button>

                <div className="w-px h-6 bg-border mx-2" />

                <div className="relative">
                    <button
                        onClick={() => setDropdownOpen(!dropdownOpen)}
                        aria-haspopup="menu"
                        aria-expanded={dropdownOpen}
                        className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-md hover:bg-surface-elevated transition-colors text-left"
                    >
                        <div className="w-9 h-9 bg-ink text-white rounded-full flex items-center justify-center font-display text-[14px] font-semibold shrink-0">
                            {initials}
                        </div>
                        <span className="hidden sm:flex flex-col min-w-0 max-w-[12rem] leading-tight">
                            <span className="text-[14px] font-semibold text-primary truncate">
                                {displayName}
                            </span>
                            {roleLabel && (
                                <span className="text-[12px] text-muted truncate">
                                    {roleLabel}
                                </span>
                            )}
                        </span>
                        <ChevronDown size={14} className="text-muted" />
                    </button>

                    {dropdownOpen && (
                        <>
                            <div
                                className="fixed inset-0 z-10"
                                onClick={() => setDropdownOpen(false)}
                            />
                            <div className="absolute right-0 mt-2 w-60 bg-surface rounded-xl shadow-pop z-20 overflow-hidden">
                                <div className="px-3 py-2.5 border-b border-border">
                                    <p className="text-[14px] font-semibold text-primary truncate">{displayName}</p>
                                    {roleLabel && (
                                        <p className="text-[13px] text-muted truncate">{roleLabel}</p>
                                    )}
                                    <p className="text-[13px] text-muted truncate">{user?.email}</p>
                                </div>
                                <div className="py-1" role="menu">
                                    <button
                                        onClick={() => {
                                            router.push('/profile');
                                            setDropdownOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[14px] text-secondary hover:bg-surface-elevated"
                                    >
                                        <User size={15} className="text-muted" />
                                        Profile
                                    </button>
                                    <button
                                        onClick={() => {
                                            router.push(settingsHref);
                                            setDropdownOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[14px] text-secondary hover:bg-surface-elevated"
                                    >
                                        <Settings size={15} className="text-muted" />
                                        Settings
                                    </button>
                                    <button
                                        onClick={() => {
                                            router.push('/settings/telephony');
                                            setDropdownOpen(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[14px] text-secondary hover:bg-surface-elevated"
                                    >
                                        Softphone
                                    </button>
                                    <button
                                        onClick={handleLogout}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[14px] text-error hover:bg-surface-elevated"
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
