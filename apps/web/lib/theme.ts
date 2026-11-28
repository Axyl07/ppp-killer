export type ThemeMode = "dark" | "light";

export const THEME_STORAGE_KEY = "rig:theme";

/**
 * Inline script executed before first paint to prevent light/dark flash.
 * Defaults to dark mode on first visit per UX guardrail (§14).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var m=(s==='light'||s==='dark')?s:'dark';document.documentElement.classList.toggle('dark',m==='dark');}catch(e){document.documentElement.classList.add('dark');}})();`;
