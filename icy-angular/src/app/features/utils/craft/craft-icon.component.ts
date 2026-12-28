import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type CraftIconKey =
  | 'hammer' | 'rifle' | 'search' | 'clock' | 'flag' | 'star' | 'help' | 'plus' | 'check'
  | 'chevron' | 'sliders' | 'gauge' | 'clipboard' | 'copy' | 'trash' | 'pin' | 'leaf' | 'warning';

/** Icônes propres à l'outil Craft, au même trait que celles du catalogue (24 px, couleur du texte). */
@Component({
  selector: 'app-craft-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  styles: `
    :host { flex: none; }
    svg { width: var(--craft-icon-size, 1.1rem); height: var(--craft-icon-size, 1.1rem); }
  `,
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      @switch (key()) {
        @case ('hammer') {
          <path d="m14.2 3.6 6.2 6.2-2.6 2.6-6.2-6.2Z" />
          <path d="M12.6 8.6 3.8 17.4a1.7 1.7 0 0 0 0 2.4l.4.4a1.7 1.7 0 0 0 2.4 0l8.8-8.8" />
        }
        @case ('rifle') {
          <path d="M2.6 9.2h15l3.8 1.4v2.4h-9l-1.4 3.2H8.2l.6-3.2H6.6L5.4 17H2.6Z" /><path d="M17.6 9.2V7.4" />
        }
        @case ('search') { <circle cx="10.8" cy="10.8" r="6.6" /><path d="m15.8 15.8 4.6 4.6" /> }
        @case ('clock') { <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /> }
        @case ('flag') { <path d="M5 21V4" /><path d="M5 4.6h12l-2.2 3.8L17 12.2H5" /> }
        @case ('star') { <path d="m12 3.6 2.5 5.3 5.8.7-4.3 4 1.1 5.8L12 16.6l-5.1 2.8L8 13.6l-4.3-4 5.8-.7Z" /> }
        @case ('help') {
          <circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.5-1.2 1-1.2 1.9" /><path d="M12 16.9v.1" />
        }
        @case ('plus') { <path d="M12 5v14M5 12h14" /> }
        @case ('chevron') { <path d="m6 9.4 6 6 6-6" /> }
        @case ('check') { <path d="m5 12.6 4.4 4.4L19 7.4" /> }
        @case ('sliders') {
          <path d="M4 7h8M18 7h2M4 17h2M12 17h8" /><circle cx="15" cy="7" r="2.4" /><circle cx="9" cy="17" r="2.4" />
        }
        @case ('gauge') {
          <path d="M4.2 17.4a8.8 8.8 0 1 1 15.6 0" /><path d="m12 13.6 4-4.8" /><circle cx="12" cy="13.6" r="1.4" />
        }
        @case ('clipboard') {
          <rect x="5" y="4.6" width="14" height="16.4" rx="2" /><path d="M9 4.6V3.4h6v1.2" /><path d="M8.6 10h6.8M8.6 14h6.8M8.6 18h4" />
        }
        @case ('copy') {
          <rect x="8.6" y="8.6" width="11" height="11" rx="2" />
          <path d="M15.4 8.6V6A1.6 1.6 0 0 0 13.8 4.4H6A1.6 1.6 0 0 0 4.4 6v7.8A1.6 1.6 0 0 0 6 15.4h2.6" />
        }
        @case ('trash') {
          <path d="M4.5 7h15M9.5 7V4.6h5V7" /><path d="m6.5 7 .9 12.2a1.4 1.4 0 0 0 1.4 1.3h6.4a1.4 1.4 0 0 0 1.4-1.3L17.5 7" />
          <path d="M10 11v5.6M14 11v5.6" />
        }
        @case ('pin') {
          <path d="M12 21.4s-6.8-6.1-6.8-11.6a6.8 6.8 0 0 1 13.6 0c0 5.5-6.8 11.6-6.8 11.6Z" /><circle cx="12" cy="9.8" r="2.4" />
        }
        @case ('leaf') { <path d="M5 19C5 11 10 6 19.5 5 19 14.5 14 19.5 5 19Z" /><path d="m5 19 8-8" /> }
        @case ('warning') { <path d="M12 3.8 21.4 20H2.6Z" /><path d="M12 10v4.6M12 17.4v.1" /> }
      }
    </svg>
  `,
})
export class CraftIconComponent {
  readonly key = input.required<CraftIconKey>();
}
