'use client';

import { useEffect, useState } from 'react';
import { useLocale } from '../../contexts/LocaleContext';
import { greetingFor } from '../../lib/funThemes.cjs';
import { FunBannerArt } from './FunThemeArt';

// The greeting card at the top of the manager dashboard when a theme is on.
export default function FunThemeBanner({ theme, name, lines }) {
    const { locale, t } = useLocale();
    const [now, setNow] = useState(null);

    useEffect(() => {
        setNow(new Date());
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);

    if (!now) return null;
    const firstName = (name || '').trim().split(/\s+/)[0];
    const date = now.toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

    return (
        <div className="fun-banner">
            <div className="fun-banner-date">{date}</div>
            <h2 className="fun-banner-title">
                {t(greetingFor(now))}{firstName ? `, ${firstName}` : ''}
            </h2>
            {lines.length > 0 && <p className="fun-banner-text">{lines.join(' · ')}</p>}
            <FunBannerArt theme={theme} />
        </div>
    );
}
