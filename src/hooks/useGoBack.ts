import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/*
 * Going back, the way a phone app (and the browser's own Back) does it.
 *
 * A back arrow that *opened* its parent page added a new step to the history,
 * so the phone's back button then returned to the page just left, and saving
 * an edit left the record in the history twice. These step back instead, and
 * only open the given page when there is nothing in this app to step back to
 * (opened from a notification or a link).
 */

/** The history position React Router keeps: 0 is the first page opened in this tab. */
const index = () => ((window.history.state as { idx?: number } | null)?.idx ?? 0);

/**
 * 1 while a popup's extra history step is on top (see BackHandlers): leaving
 * from inside a dialog — "Delete", then back to the list — steps past it too.
 */
const popupStep = () => ((window.history.state as { kynPopup?: boolean } | null)?.kynPopup ? 1 : 0);

/** True when there is a page of this app to step back to. */
export const canGoBack = () => typeof window !== "undefined" && index() > 0;

const KEY = "kyn:paths";
const read = (): Record<number, string> => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

/** The address of the page one step back, when known. */
export const previousPath = (): string | null => (canGoBack() ? read()[index() - 1] ?? null : null);

/** Remembers which page sits at each step, so "up to the list" can tell whether the list is one step back. */
export function HistoryTracker() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    const paths = read();
    paths[index()] = pathname + search;
    try { sessionStorage.setItem(KEY, JSON.stringify(paths)); } catch { /* private mode: back still works */ }
  }, [pathname, search]);
  return null;
}

/**
 * `goBack(fallback)`: one step back, or `fallback` (replacing this page) when
 * there is none. `goUp(path)`: to a parent page such as a list — a step back
 * when that page is the one before (keeping its filters and place), else open it.
 */
export function useGoBack() {
  const navigate = useNavigate();
  const goBack = useCallback((fallback: string) => {
    if (canGoBack()) navigate(-(1 + popupStep()));
    else navigate(fallback, { replace: true });
  }, [navigate]);
  const goUp = useCallback((path: string) => {
    const prev = previousPath();
    if (prev && prev.split("?")[0] === path.split("?")[0]) navigate(-(1 + popupStep()));
    else navigate(path);
  }, [navigate]);
  return { goBack, goUp };
}
