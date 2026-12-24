'use client';

import { createContext, useCallback, useContext, useState, useEffect } from 'react';
import { FUN_THEMES, CLASSIC, readChoice, writeChoice, nextChoice, effectiveFunTheme } from '../lib/funThemes.cjs';

const ThemeContext = createContext({
    theme: 'light',
    toggleTheme: () => { },
    setThemeMode: () => { },
    funTheme: null,
    funChoice: CLASSIC,
    funThemesAllowed: false,
    chooseFunTheme: () => { },
    setFunThemeUser: () => { },
});

function applyAppearance(theme, funTheme) {
    const root = document.documentElement;
    const dark = funTheme ? FUN_THEMES[funTheme].dark : theme === 'dark';
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    if (funTheme) root.setAttribute('data-fun-theme', funTheme);
    else root.removeAttribute('data-fun-theme');
}

export function ThemeProvider({ children }) {
    const [theme, setTheme] = useState('light');
    const [mounted, setMounted] = useState(false);
    const [funUserId, setFunUserId] = useState(null);
    const [funChoice, setFunChoice] = useState(CLASSIC);

    useEffect(() => {
        setMounted(true);
        const storedTheme = localStorage.getItem('theme');
        const initial = storedTheme === 'dark' ? 'dark' : 'light';
        setTheme(initial);
        applyAppearance(initial, null);
    }, []);

    useEffect(() => {
        setFunChoice(funUserId === null ? CLASSIC : readChoice(localStorage, funUserId));
    }, [funUserId]);

    const funTheme = funUserId === null ? null : effectiveFunTheme(funChoice, new Date());

    useEffect(() => {
        if (mounted) applyAppearance(theme, funTheme);
    }, [mounted, theme, funTheme]);

    const setFunThemeUser = useCallback((userId, allowed) => {
        setFunUserId(allowed && userId != null ? userId : null);
    }, []);

    const chooseFunTheme = useCallback((picked) => {
        if (funUserId === null) return;
        setFunChoice((previous) => {
            const next = nextChoice(previous, picked);
            writeChoice(localStorage, funUserId, next);
            return next;
        });
    }, [funUserId]);

    const setThemeMode = (mode) => {
        if (funTheme) chooseFunTheme(null);
        setTheme(mode);
        localStorage.setItem('theme', mode);
    };

    // With a manager theme on, the light/dark button first brings back the normal look.
    const toggleTheme = () => {
        if (funTheme) {
            chooseFunTheme(null);
            return;
        }
        setThemeMode(theme === 'light' ? 'dark' : 'light');
    };

    if (!mounted) {
        return <>{children}</>;
    }

    return (
        <ThemeContext.Provider value={{
            theme,
            toggleTheme,
            setThemeMode,
            funTheme,
            funChoice,
            funThemesAllowed: funUserId !== null,
            chooseFunTheme,
            setFunThemeUser,
        }}>
            {children}
        </ThemeContext.Provider>
    );
}

export const useTheme = () => useContext(ThemeContext);
