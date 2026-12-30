import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { Subscription, catchError, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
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
  private readonly subscription = new Subscription();

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly guideService: GuideService,
    private readonly title: Title,
    private readonly meta: Meta
  ) {}

  ngOnInit(): void {
    this.subscription.add(this.route.paramMap.pipe(
      map(params => params.get('slug') ?? ''),
      distinctUntilChanged(),
      tap(() => this.guide = null),
      switchMap(slug => this.guideService.getPublished(slug).pipe(
        map(remote => mergePublishedGuide(emptyGuideDocument(slug), remote)),
        catchError(() => of(emptyGuideDocument(slug)))
      ))
    ).subscribe(guide => {
      this.guide = guide;
      this.describePage();
    }));
    // SeoService repose le titre de la route à chaque navigation, y compris vers le même guide.
    this.subscription.add(this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => this.describePage()));
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  private describePage(): void {
    const guide = this.guide;
    if (!guide?.sections.length) {
      return;
    }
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
