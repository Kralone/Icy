import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ExecutiveHangarComponent } from './executive-hangar.component';

const SYNCED_CONFIG = {
  initialOpenTime: '2026-12-23T23:49:17.924Z',
  openDurationMs: 3900098,
  closeDurationMs: 7200181,
  gameVersion: '5.0.0-LIVE',
  serverVersion: '13459838',
  sourceUpdatedOn: '2026-12-23',
  sourceUrl: 'https://exec.xyxyll.com/',
  syncedAt: '2026-12-31T15:40:00Z'
};

describe('Executive hangar navigation', () => {
  let component: ExecutiveHangarComponent;
  let router: Router;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    router = TestBed.inject(Router);
    component = TestBed.runInInjectionContext(() => new ExecutiveHangarComponent(
      {} as any,
      {getConfig: () => of({data: {initialOpenTime: '2026-02-01T22:09:54.775Z'}})} as any,
      {hasToken: () => false} as any,
      router
    ));
  });
  afterEach(() => component.ngOnDestroy());

  it('opens the ships tab directly from a shared URL', async () => {
    await router.navigate([], {queryParams: {view: 'ships'}});
    component.ngOnInit();
    expect(component.selectedTab).toBe('ships');
    expect(component.scheduleRows.length).toBe(10);
  });

  it('keeps other query parameters when returning to the status tab', async () => {
    await router.navigate([], {queryParams: {view: 'ships', source: 'shared'}});
    component.ngOnInit();
    component.setTab('status');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(component.selectedTab).toBe('status');
    expect(router.url).not.toContain('view=');
    expect(router.url).toContain('source=shared');
  });

  it('keeps the historical durations and shows no game version before any sync', () => {
    component.ngOnInit();
    expect(component.openDuration).toBe(3900338);
    expect(component.closeDuration).toBe(7200623);
    expect(component.gameVersion).toBeNull();
    expect(component.sourceHost).toBeNull();
  });
});

describe('Executive hangar timer', () => {
  let component: ExecutiveHangarComponent;
  let api: { getConfig: ReturnType<typeof vi.fn>; syncFromSource: ReturnType<typeof vi.fn> };

  function build(config: unknown, now: string): void {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    api = { getConfig: vi.fn(() => of({ data: config })), syncFromSource: vi.fn() };
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    component = TestBed.runInInjectionContext(() => new ExecutiveHangarComponent(
      {} as any, api as any, { hasToken: () => false } as any, TestBed.inject(Router)
    ));
    component.ngOnInit();
  }

  afterEach(() => {
    component.ngOnDestroy();
    vi.useRealTimers();
  });

  it('uses the durations, game version and source sent by the server', () => {
    build(SYNCED_CONFIG, '2026-12-31T15:30:00Z');

    expect(component.openDuration).toBe(3900098);
    expect(component.closeDuration).toBe(7200181);
    expect(component.cycleDuration).toBe(11100279);
    expect(component.gameVersion).toBe('5.0.0-LIVE');
    expect(component.sourceUpdatedOn).toBe('2026-12-23');
    expect(component.sourceHost).toBe('exec.xyxyll.com');
  });

  it('places the cursor between the last closing and the next one while offline', () => {
    // 59 cycles après l'ancre, le hangar a fermé à 14:49:34 UTC et rouvre à 16:49:34 UTC.
    build(SYNCED_CONFIG, '2026-12-31T15:30:00Z');

    expect(component.isOnline).toBe(false);
    expect(component.nextChangeLabel).toBe('Ouverture dans');
    expect(component.countdown).toBe('1:19:34');
    expect(component.circles).toEqual(['green', 'red', 'red', 'red', 'red']);
    const bar = component.cycleBar!;
    expect(bar.startsAt.toISOString()).toBe('2026-12-31T14:49:34.483Z');
    expect(bar.opensAt.toISOString()).toBe('2026-12-31T16:49:34.664Z');
    expect(bar.closesAt.toISOString()).toBe('2026-12-31T17:54:34.762Z');
    expect(bar.offlineShare).toBeCloseTo(64.86, 1);
    expect(bar.progress).toBeCloseTo(21.85, 1);
    expect(bar.offlineFill).toBeCloseTo(33.69, 1);
    expect(bar.onlineFill).toBe(0);
    expect(bar.ticks.length).toBe(9);
  });

  it('fills the online part of the bar once the hangar is open', () => {
    build(SYNCED_CONFIG, '2026-12-31T17:20:00Z');

    expect(component.isOnline).toBe(true);
    expect(component.nextChangeLabel).toBe('Fermeture dans');
    expect(component.countdown).toBe('34:34');
    expect(component.circles).toEqual(['green', 'green', 'green', 'empty', 'empty']);
    expect(component.cycleBar!.offlineFill).toBe(100);
    expect(component.cycleBar!.onlineFill).toBeCloseTo(46.8, 1);
    expect(component.cycleBar!.progress).toBeGreaterThan(component.cycleBar!.offlineShare);
  });

  it('formats the delay before each change without seconds', () => {
    build(SYNCED_CONFIG, '2026-12-31T15:30:00Z');

    expect(component.relativeDelay(new Date('2026-12-31T15:30:40Z'))).toBe('< 1 min');
    expect(component.relativeDelay(new Date('2026-12-31T15:42:10Z'))).toBe('12 min');
    expect(component.relativeDelay(new Date('2026-12-31T16:49:34Z'))).toBe('1 h 19 min');
    expect(component.relativeDelay(new Date('2026-12-31T17:35:00Z'))).toBe('2 h 05 min');
    expect(component.relativeDelay(new Date('2026-12-31T17:30:20Z'))).toBe('2 h');
  });

  it('applies the timer returned by a sync and closes the dialog', () => {
    build({ initialOpenTime: '2026-02-01T22:09:54.775Z' }, '2026-12-31T15:30:00Z');
    component.canManageTiming = true;
    component.showTimingModal = true;
    api.syncFromSource.mockReturnValue(of({ data: SYNCED_CONFIG }));

    component.syncFromSource();

    expect(api.syncFromSource).toHaveBeenCalledTimes(1);
    expect(component.gameVersion).toBe('5.0.0-LIVE');
    expect(component.openDuration).toBe(3900098);
    expect(component.countdown).toBe('1:19:34');
    expect(component.showTimingModal).toBe(false);
    expect(component.syncing).toBe(false);
  });

  it('keeps the current timer and reports a failed sync', () => {
    build(SYNCED_CONFIG, '2026-12-31T15:30:00Z');
    component.canManageTiming = true;
    component.showTimingModal = true;
    api.syncFromSource.mockReturnValue(throwError(() => new Error('502')));

    component.syncFromSource();

    expect(component.timingError).toBe('Synchronisation impossible.');
    expect(component.gameVersion).toBe('5.0.0-LIVE');
    expect(component.showTimingModal).toBe(true);
    expect(component.syncing).toBe(false);
  });

  it('does not sync for a visitor who cannot manage the timer', () => {
    build(SYNCED_CONFIG, '2026-12-31T15:30:00Z');

    component.syncFromSource();

    expect(api.syncFromSource).not.toHaveBeenCalled();
  });
});
