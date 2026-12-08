import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/*
 * Back, done the way people expect from an app:
 *  - with a sheet, dialog or menu open, the phone's back button (or swipe)
 *    closes it, instead of leaving the page underneath;
 *  - coming back to a page puts it where you were (the same row of a long
 *    list), and opening a new page starts at its top.
 */

const POPUPS = ['[role="dialog"][data-state="open"]', '[role="alertdialog"][data-state="open"]',
  '[role="listbox"][data-state="open"]', '[role="menu"][data-state="open"]'].join(",");
const openPopups = () => document.querySelectorAll(POPUPS).length;
const onMarker = () => !!(window.history.state as { kynPopup?: boolean } | null)?.kynPopup;

/** While a popup is open there is one extra step in the history, so Back closes the popup. */
export function useBackClosesPopups(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let pushed = false;
    let frame = 0;

    const check = () => {
      const n = openPopups();
      if (n > 0 && !pushed) {
        // Same address, same router state, plus a mark: nothing visible changes.
        window.history.pushState({ ...(window.history.state ?? {}), kynPopup: true }, "");
        pushed = true;
      } else if (n === 0 && pushed) {
        pushed = false;
        // Closed with its own button: take the extra step away again — unless
        // the app has already moved on (a link inside it, a step back).
        setTimeout(() => { if (onMarker() && openPopups() === 0) window.history.back(); }, 60);
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(check); };

    const onPop = () => {
      if (pushed && !onMarker()) {
        // Back was pressed with a popup open: close the top one (as Escape does).
        pushed = false;
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        // One that refused to close (unsaved changes), or one under it, keeps its step.
        setTimeout(check, 80);
      } else if (!pushed && onMarker() && openPopups() === 0) {
        // Landed on a step left over from a popup that is gone: skip it.
        window.history.back();
      }
    };

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
    window.addEventListener("popstate", onPop);
    return () => {
      observer.disconnect();
      window.removeEventListener("popstate", onPop);
      cancelAnimationFrame(frame);
    };
  }, [enabled]);
}

const SCROLL_KEY = "kyn:scroll";
const readScroll = (): Record<string, number> => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? "{}"); } catch { return {}; } };

/** Each page remembers how far down it was; Back returns there, a new page opens at the top. */
export function useScrollMemory() {
  const location = useLocation();
  const type = useNavigationType();
  const lastPath = useRef(location.pathname);
  // The page on screen now. A scroll the browser makes while swapping pages
  // (the new one is shorter) must not be saved as the old page's place.
  const shown = useRef(location.key);

  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  }, []);

  // Remember this page's place as it scrolls.
  useEffect(() => {
    const key = location.key;
    let t = 0;
    const save = () => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        if (shown.current !== key) return;
        const all = readScroll();
        all[key] = window.scrollY;
        try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all)); } catch { /* ignore */ }
      }, 120);
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => { clearTimeout(t); window.removeEventListener("scroll", save); };
  }, [location.key]);

  // A restore under way, to stop when another page opens or a finger moves the page.
  const stopRestore = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = location.key;
    const samePage = lastPath.current === location.pathname;
    lastPath.current = location.pathname;

    if (type === "REPLACE" && samePage) {
      // The same page changing its own address (a filter, a tab, settling its
      // search on opening): it keeps its place, and a restore under way goes on.
      const all = readScroll();
      if (all[before] !== undefined) {
        all[location.key] = all[before];
        try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all)); } catch { /* ignore */ }
      }
      return;
    }

    stopRestore.current();
    const saved = readScroll()[location.key];
    if (type === "POP" && saved !== undefined) {
      // The page's rows load a moment after it opens: keep trying until it is tall enough.
      const until = Date.now() + 2500;
      let frame = 0;
      const stop = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("touchstart", stop);
        window.removeEventListener("wheel", stop);
      };
      const tryRestore = () => {
        const fits = document.documentElement.scrollHeight - window.innerHeight >= saved - 2;
        if (fits) { window.scrollTo(0, saved); stop(); return; }
        if (Date.now() < until) frame = requestAnimationFrame(tryRestore);
      };
      // A finger on the screen means they have moved on: stop pulling the page.
      window.addEventListener("touchstart", stop, { passive: true });
      window.addEventListener("wheel", stop, { passive: true });
      stopRestore.current = stop;
      tryRestore();
      return;
    }
    // A new page starts at its top.
    if (!samePage) window.scrollTo(0, 0);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps
}
