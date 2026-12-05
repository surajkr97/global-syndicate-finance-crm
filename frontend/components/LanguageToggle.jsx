'use client';

import { Languages } from 'lucide-react';
import { useLocale } from '../contexts/LocaleContext';

/**
 * EN / हिं locale toggle for the sales-loop UI (Phase 7.4).
 * `isOpen` mirrors the sidebar's expanded/collapsed state.
 */
export default function LanguageToggle({ isOpen = true }) {
    const { locale, toggleLocale } = useLocale();

    return (
        <button
            type="button"
            onClick={toggleLocale}
            aria-label={locale === 'en' ? 'Switch to Hindi' : 'Switch to English'}
            title={locale === 'en' ? 'हिन्दी में बदलें' : 'Switch to English'}
            className={`nav-item group ${isOpen ? '' : 'justify-center px-0'}`}
        >
            <Languages size={16} strokeWidth={1.75} className="nav-icon" />
            {isOpen && (
                <span className="text-[14px] font-medium flex-1 text-left">
                    {locale === 'en' ? 'English' : 'हिन्दी'}
                </span>
            )}
            {isOpen && (
                <span className="nav-count">
                    {locale === 'en' ? 'हिं' : 'EN'}
                </span>
            )}
        </button>
    );
}
