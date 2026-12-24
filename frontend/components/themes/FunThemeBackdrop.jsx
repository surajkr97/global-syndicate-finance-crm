'use client';

import { useEffect } from 'react';
import { FunBackdropArt } from './FunThemeArt';

const FONT_ID = 'fun-theme-font';
const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Nunito:wght@700;800&display=swap';

// The page background of a manager theme, drawn behind everything. It also loads the rounded heading font,
// so nobody without a theme downloads it.
export default function FunThemeBackdrop({ theme }) {
    useEffect(() => {
        if (document.getElementById(FONT_ID)) return;
        const link = document.createElement('link');
        link.id = FONT_ID;
        link.rel = 'stylesheet';
        link.href = FONT_HREF;
        document.head.appendChild(link);
    }, []);

    return (
        <div className="fun-backdrop" aria-hidden="true">
            <FunBackdropArt theme={theme} />
        </div>
    );
}
