export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Lets the `[data-flip]` elements of a list glide to their new place. Call it before the list changes
 * and run the returned function once the new state is rendered.
 */
export function recordFlip(container: HTMLElement): () => void {
  if (prefersReducedMotion()) {
    return () => undefined;
  }
  const items = () => [...container.querySelectorAll<HTMLElement>('[data-flip]')].filter((item) => item.offsetParent);
  const before = new Map(items().map((item) => [item.dataset['flip'], item.getBoundingClientRect().top]));
  if (!before.size) {
    return () => undefined;
  }
  return () => {
    for (const item of items()) {
      const previousTop = before.get(item.dataset['flip']);
      if (previousTop === undefined) {
        item.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        continue;
      }
      const distance = previousTop - item.getBoundingClientRect().top;
      if (Math.abs(distance) > 1) {
        item.animate(
          [{ transform: `translateY(${distance}px)` }, { transform: 'none' }],
          { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
      }
    }
  };
}
