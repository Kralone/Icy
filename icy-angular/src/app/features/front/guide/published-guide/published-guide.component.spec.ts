import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { GuideService } from '../../../../core/services/guide/guide.service';
import { Guide } from '../../../../model/guide.model';
import { PublishedGuideComponent } from './published-guide.component';

const stored: Guide = {
  id: 7,
  slug: 'storm-breaker',
  title: 'Guide Storm Breaker',
  summary: 'Accès, puzzles et récompenses.',
  content: '{"readTime": "10 min", "sections": [{"id": "acces", "title": "Accès"}]}',
  status: 'LIVE',
  published: true,
  gameVersion: 'Alpha 4.9',
  updatedAt: '2026-12-30T08:00:00',
  createdAt: '2026-12-30T08:00:00'
};

describe('PublishedGuideComponent', () => {
  const params = new BehaviorSubject(convertToParamMap({ slug: 'storm-breaker' }));
  const routerEvents = new Subject<unknown>();
  const title = { setTitle: vi.fn() };
  const meta = { updateTag: vi.fn() };

  function create(getPublished: GuideService['getPublished']): PublishedGuideComponent {
    return new PublishedGuideComponent(
      { paramMap: params.asObservable() } as unknown as ActivatedRoute,
      { events: routerEvents.asObservable() } as unknown as Router,
      { getPublished } as unknown as GuideService,
      title as unknown as Title,
      meta as unknown as Meta
    );
  }

  beforeEach(() => {
    title.setTitle.mockClear();
    meta.updateTag.mockClear();
    params.next(convertToParamMap({ slug: 'storm-breaker' }));
  });

  it('shows the guide stored under the slug of the address', () => {
    const getPublished = vi.fn(() => of(stored));
    const component = create(getPublished);

    component.ngOnInit();

    expect(getPublished).toHaveBeenCalledWith('storm-breaker');
    expect(component.guide?.title).toBe('Guide Storm Breaker');
    expect(component.guide?.readTime).toBe('10 min');
    expect(component.guide?.sections).toEqual([{ id: 'acces', title: 'Accès' }]);
    expect(title.setTitle).toHaveBeenCalledWith('Guide Storm Breaker | IceForge Industries');
    expect(meta.updateTag).toHaveBeenCalledWith({ name: 'description', content: 'Accès, puzzles et récompenses.' });
  });

  it('shows an unpublished guide as empty and leaves the page title alone', () => {
    const component = create(vi.fn(() => throwError(() => ({ status: 404 }))));

    component.ngOnInit();

    expect(component.guide?.sections).toEqual([]);
    expect(title.setTitle).not.toHaveBeenCalled();
  });

  it('puts the guide title back after a navigation that keeps the same slug', () => {
    const getPublished = vi.fn(() => of(stored));
    const component = create(getPublished);
    component.ngOnInit();
    title.setTitle.mockClear();

    routerEvents.next(new NavigationEnd(2, '/guides/storm-breaker?source=menu', '/guides/storm-breaker?source=menu'));

    expect(getPublished).toHaveBeenCalledTimes(1);
    expect(title.setTitle).toHaveBeenCalledWith('Guide Storm Breaker | IceForge Industries');
  });

  it('loads the other guide when the slug of the address changes', () => {
    const getPublished = vi.fn((slug: string) => of({ ...stored, slug, title: `Guide ${slug}` }));
    const component = create(getPublished);

    component.ngOnInit();
    params.next(convertToParamMap({ slug: 'salvage-vulture' }));

    expect(getPublished).toHaveBeenLastCalledWith('salvage-vulture');
    expect(component.guide?.title).toBe('Guide salvage-vulture');
  });
});
