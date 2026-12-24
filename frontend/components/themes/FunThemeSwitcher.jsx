'use client';

import { useEffect, useRef, useState } from 'react';
import { Flower2, Star, Waves, Leaf, Snowflake, Shuffle, Palette } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useT } from '../../contexts/LocaleContext';
import { FUN_THEME_KEYS, FUN_THEMES, SURPRISE } from '../../lib/funThemes.cjs';

const ICONS = { sakura: Flower2, starry: Star, ocean: Waves, garden: Leaf, winter: Snowflake };
const SURPRISE_COLOR = '#9333ea';

// Theme buttons in the top bar, for managers only. Wide screens show them in a row;
// narrower ones get one palette button that opens them as a menu.
export default function FunThemeSwitcher() {
    const t = useT();
    const { funThemesAllowed, funChoice, chooseFunTheme } = useTheme();
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    if (!funThemesAllowed) return null;

    const options = [
        ...FUN_THEME_KEYS.map((key) => ({ key, label: t(FUN_THEMES[key].label), color: FUN_THEMES[key].color, Icon: ICONS[key], on: funChoice.mode === 'theme' && funChoice.theme === key })),
        { key: SURPRISE, label: t('Surprise me'), hint: t('A new theme every day'), color: SURPRISE_COLOR, Icon: Shuffle, on: funChoice.mode === SURPRISE },
    ];
    const pickOption = (key) => {
        chooseFunTheme(key);
        setOpen(false);
    };
    const titleFor = (o) => (o.on ? `${o.label}. ${t('Click again for the normal look')}` : o.hint ? `${o.label}: ${o.hint}` : o.label);

    return (
        <div ref={wrapRef} className="fun-switch relative shrink-0" role="group" aria-label={t('Themes')}>
            <div className="fun-switch-row hidden xl:inline-flex">
                {options.map((o, i) => (
                    <span key={o.key} className="inline-flex items-center">
                        {i === FUN_THEME_KEYS.length && <span className="fun-switch-sep" aria-hidden="true" />}
                        <button
                            type="button"
                            onClick={() => pickOption(o.key)}
                            aria-pressed={o.on}
                            aria-label={o.label}
                            title={titleFor(o)}
                            className="fun-switch-btn"
                            style={{ '--fun-on': o.color }}
                        >
                            <o.Icon size={16} strokeWidth={1.9} color={o.color} aria-hidden="true" />
                        </button>
                    </span>
                ))}
            </div>

            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-haspopup="true"
                aria-label={t('Themes')}
                title={t('Themes')}
                className="xl:hidden inline-flex h-8 w-8 items-center justify-center rounded-md text-accent hover:bg-surface-elevated transition-colors"
            >
                <Palette size={17} strokeWidth={2} aria-hidden="true" />
            </button>
            {open && (
                <div className="fun-switch-menu xl:hidden">
                    {options.map((o) => (
                        <button
                            key={o.key}
                            type="button"
                            onClick={() => pickOption(o.key)}
                            aria-pressed={o.on}
                            title={titleFor(o)}
                            className="fun-switch-tile"
                            style={{ '--fun-on': o.color }}
                        >
                            <o.Icon size={18} strokeWidth={1.9} color={o.color} aria-hidden="true" />
                            <span>{o.label}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
