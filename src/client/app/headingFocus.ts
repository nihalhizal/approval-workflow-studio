/**
 * Focus handoff after client-side navigation.
 *
 * Keyboard and screen reader users should land on the new page's heading, as
 * they would after a full page load. The heading often renders only after its
 * data loads, so the layout leaves a request that the heading picks up when
 * it mounts; if the heading is already there, the layout focuses it directly.
 */
let pending = false;

export function requestHeadingFocus(): void {
  pending = true;
}

/** Returns whether a focus request was waiting, and clears it. */
export function takeHeadingFocusRequest(): boolean {
  const wasPending = pending;
  pending = false;
  return wasPending;
}
