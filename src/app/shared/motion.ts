import { DestroyRef, ElementRef, Injector, afterNextRender, inject } from '@angular/core';

const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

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
  const before = new Map(items().map((item) => [item.dataset['flip'], item.getBoundingClientRect()]));
  if (!before.size) {
    return () => undefined;
  }
  return () => {
    const moves = items().map((item) => ({ item, from: before.get(item.dataset['flip']), to: item.getBoundingClientRect() }));
    for (const { item, from, to } of moves) {
      if (!isOnScreen(to) && !(from && isOnScreen(from))) {
        continue;
      }
      if (!from) {
        item.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        continue;
      }
      const [x, y] = [from.left - to.left, from.top - to.top];
      if (Math.abs(x) > 1 || Math.abs(y) > 1) {
        item.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 260, easing: EASE_OUT });
      }
    }
  };
}

/** `recordFlip` for the own component: call the returned function right before its list changes. */
export function injectGlide(): () => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  const destroyRef = inject(DestroyRef);
  return () => {
    // "Rückgängig" stays on the screen when its page is left, and then there is nothing to move
    if (!destroyRef.destroyed) {
      afterNextRender(recordFlip(host), { injector });
    }
  };
}

/** Scrolls just far enough to show what a tap has opened; `scroll-margin` in `styles.scss` clears the tab bar. */
export function injectReveal(): (selector: string) => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  return (selector) => afterNextRender(() => reveal(host.querySelector(selector)), { injector });
}

function reveal(element: Element | null): void {
  element?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
}

/** Every `<details>` opens and closes smoothly instead of pushing the content below in one jump. */
export function animateDetails(): void {
  document.addEventListener('click', (event) => {
    const details = (event.target as Element).closest('summary')?.parentElement;
    if (!details || prefersReducedMotion()) {
      return;
    }
    const from = details.offsetHeight;
    requestAnimationFrame(() => {
      const animation = details.animate(
        [{ height: `${from}px`, overflow: 'clip' }, { height: `${details.offsetHeight}px`, overflow: 'clip' }],
        { duration: 240, easing: EASE_OUT },
      );
      animation.onfinish = () => details.hasAttribute('open') && reveal(details);
    });
  });
}

function isOnScreen({ top, bottom }: DOMRect): boolean {
  return bottom > 0 && top < innerHeight;
}
