/** A phone or a touch screen: hints speak of taps, not of clicks and keys. */
export function isTouchScreen(): boolean {
  // The menu is also built where there is no page at all.
  if (typeof window === "undefined") return false;
  return !!(
    window.innerWidth < 768 ||
    document.documentElement.classList.contains("mobile-touch") ||
    window.matchMedia?.("(pointer: coarse)").matches
  );
}
