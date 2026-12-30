import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { Subscription, catchError, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { GuideService } from '../../../../core/services/guide/guide.service';
import { emptyGuideDocument, mergePublishedGuide } from '../guide-published.utils';
import { GuideTemplateComponent } from '../guide-template/guide-template.component';
import { GuideDocument } from '../guide-template/guide-template.types';

/** Page d'un guide saisi dans l'administration : tout son contenu vient de la base. */
@Component({
  selector: 'front-published-guide',
  standalone: true,
  imports: [GuideTemplateComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `@if (guide) { <front-guide-template [guide]="guide"></front-guide-template> }`
})
export class PublishedGuideComponent implements OnInit, OnDestroy {
  guide: GuideDocument | null = null;
  private subscription?: Subscription;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly guideService: GuideService,
    private readonly title: Title,
    private readonly meta: Meta
  ) {}

  ngOnInit(): void {
    this.subscription = this.route.paramMap.pipe(
      map(params => params.get('slug') ?? ''),
      distinctUntilChanged(),
      tap(() => this.guide = null),
      switchMap(slug => this.guideService.getPublished(slug).pipe(
        map(remote => mergePublishedGuide(emptyGuideDocument(slug), remote)),
        catchError(() => of(emptyGuideDocument(slug)))
      ))
    ).subscribe(guide => {
      this.guide = guide;
      if (guide.sections.length) {
        this.describePage(guide);
      }
    });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  private describePage(guide: GuideDocument): void {
    const pageTitle = `${guide.title} | IceForge Industries`;
    this.title.setTitle(pageTitle);
    this.meta.updateTag({ property: 'og:title', content: pageTitle });
    this.meta.updateTag({ name: 'twitter:title', content: pageTitle });
    if (guide.subtitle) {
      this.meta.updateTag({ name: 'description', content: guide.subtitle });
      this.meta.updateTag({ property: 'og:description', content: guide.subtitle });
      this.meta.updateTag({ name: 'twitter:description', content: guide.subtitle });
    }
  }
}
