import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "site-theme";
const query = () => window.matchMedia?.("(prefers-color-scheme: dark)");

function savedTheme() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

// Light / night mode. index.html sets data-theme before first paint; this keeps it
// in sync, follows the system setting until the visitor picks a mode, and remembers
// that choice.
export default function useColorTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const media = query();
    if (!media) return undefined;
    const follow = (event) => { if (!savedTheme()) setTheme(event.matches ? "dark" : "light"); };
    media.addEventListener?.("change", follow);
    return () => media.removeEventListener?.("change", follow);
  }, []);

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode: keep it for this page only */ }
      return next;
    });
  }, []);

  return [theme, toggle];
}
