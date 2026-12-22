import { AfterViewInit, Directive, ElementRef, inject } from '@angular/core';

/** The photo that currently takes part in the page transition; its name has to be unique on the page. */
let growing: HTMLElement | null = null;
/** Link of the dish that was opened last: on the way back the photo shrinks to its place again. */
let opened: string | null = null;

/** The photo of the tapped dish grows into the header of its page (`dish-photo` in `styles.scss`). */
@Directive({ selector: 'a[appGrowPhoto]', host: { '(click)': 'open()' } })
export class GrowPhotoDirective implements AfterViewInit {
  private readonly link = inject<ElementRef<HTMLAnchorElement>>(ElementRef).nativeElement;

  ngAfterViewInit(): void {
    if (opened && this.link.href === opened) {
      this.mark();
      opened = null;
    }
  }

  open(): void {
    opened = this.link.href;
    this.mark();
  }

  private mark(): void {
    growing?.style.removeProperty('view-transition-name');
    growing = (this.link.closest('.meal-card') ?? this.link).querySelector('img');
    growing?.style.setProperty('view-transition-name', 'dish-photo');
  }
}
