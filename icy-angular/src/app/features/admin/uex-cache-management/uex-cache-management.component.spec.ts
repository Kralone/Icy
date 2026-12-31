import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of, Subject, throwError} from 'rxjs';
import {vi} from 'vitest';
import {UexCacheManagementComponent} from './uex-cache-management.component';
import {UexDatasetService} from '../../../core/services/uex/uex-dataset.service';
import {ExecutiveHangarApiService} from '../../../core/services/utils/executive-hangar-api.service';

const SYNCED_SOURCE = {
  sourceUrl: 'https://exec.xyxyll.com/',
  syncedAt: '2026-12-31T16:05:00Z',
  gameVersion: '5.0.0-LIVE',
  serverVersion: '13459838',
  sourceUpdatedOn: '2026-12-23',
  initialOpenTime: '2026-12-23T23:49:17.924Z',
  openDurationMs: 3_900_098,
  closeDurationMs: 7_200_181,
  applied: true
};

async function createPanel(hangar: Record<string, unknown>, uex: Record<string, unknown> = {}) {
  const service = {
    listDatasets: vi.fn(() => of({data: []})),
    getCurrentCatalogSync: vi.fn(() => of({data: null})),
    getDataset: vi.fn(),
    refreshDataset: vi.fn(),
    scrapeAllCatalogSources: vi.fn(),
    scrapeAndMapCatalogScope: vi.fn(),
    ...uex
  };
  const hangarApi = {
    getSourceStatus: vi.fn(() => of({data: SYNCED_SOURCE})),
    syncFromSource: vi.fn(() => of({data: {gameVersion: '5.0.0-LIVE'}})),
    ...hangar
  };
  await TestBed.configureTestingModule({
    imports: [UexCacheManagementComponent],
    providers: [
      provideRouter([]),
      {provide: UexDatasetService, useValue: service},
      {provide: ExecutiveHangarApiService, useValue: hangarApi}
    ]
  }).compileComponents();
  const fixture = TestBed.createComponent(UexCacheManagementComponent);
  fixture.detectChanges();
  const card = () => fixture.nativeElement.querySelector('.hangar-source') as HTMLElement | null;
  return {fixture, service, hangarApi, card};
}

describe('UexCacheManagementComponent Hangar exécutif source', () => {
  it('shows the source with its state, game version and last collection', async () => {
    const {fixture, card} = await createPanel({});

    expect(card()?.textContent).toContain('Hangar exécutif');
    expect(card()?.textContent).toContain('exec.xyxyll.com');
    expect(card()?.textContent).toContain('Synchronisée');
    expect(card()?.textContent).toContain('5.0.0-LIVE');
    expect(card()?.querySelector('.sync-chip')?.classList.contains('ready')).toBe(true);
    expect(fixture.componentInstance.trackedSourceCount).toBe(1);
    expect(fixture.componentInstance.synchronizedDatasetCount).toBe(1);
  });

  it('tells a manual setting and a never synced source apart from a synced one', async () => {
    const manual = await createPanel({getSourceStatus: vi.fn(() => of({data: {...SYNCED_SOURCE, applied: false}}))});
    expect(manual.card()?.textContent).toContain('Réglage manuel');
    expect(manual.card()?.querySelector('.sync-chip')?.classList.contains('ready')).toBe(false);
    TestBed.resetTestingModule();

    const pending = await createPanel({getSourceStatus: vi.fn(() => of({data: {
      sourceUrl: 'https://exec.xyxyll.com/', syncedAt: null, gameVersion: null, serverVersion: null,
      sourceUpdatedOn: null, initialOpenTime: null, openDurationMs: null, closeDurationMs: null, applied: false
    }}))});
    expect(pending.card()?.textContent).toContain('À initialiser');
    expect(pending.card()?.textContent).toContain('Jamais');
    expect(pending.fixture.componentInstance.synchronizedDatasetCount).toBe(0);
  });

  it('syncs the hangar alone from its card, without starting a catalog run', async () => {
    const {fixture, service, hangarApi, card} = await createPanel({});

    (card()?.querySelector('.single-refresh') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(hangarApi.syncFromSource).toHaveBeenCalledTimes(1);
    expect(hangarApi.getSourceStatus).toHaveBeenCalledTimes(2);
    expect(service.refreshDataset).not.toHaveBeenCalled();
    expect(service.scrapeAllCatalogSources).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.success-notice').textContent).toContain('Hangar exécutif synchronisé, version 5.0.0-LIVE.');
  });

  it('syncs the hangar alone from the category list', async () => {
    const {fixture, service, hangarApi} = await createPanel({});
    const confirm = vi.spyOn(window, 'confirm');

    fixture.componentInstance.onMapScopeChange('EXEC_HANGAR');
    fixture.componentInstance.scrapeAndMap();

    expect(hangarApi.syncFromSource).toHaveBeenCalledTimes(1);
    expect(service.scrapeAndMapCatalogScope).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('reports a source that cannot be read and keeps the card as it was', async () => {
    const {fixture, hangarApi, card} = await createPanel({
      syncFromSource: vi.fn(() => throwError(() => ({error: {messageDetail: {message: 'Synchronisation impossible : Source injoignable : https://exec.xyxyll.com/'}}})))
    });

    fixture.componentInstance.syncHangar();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.error-notice').textContent).toContain('Source injoignable');
    expect(hangarApi.getSourceStatus).toHaveBeenCalledTimes(1);
    expect(card()?.textContent).toContain('Synchronisée');
    expect(fixture.componentInstance.syncingHangar).toBe(false);
  });

  it('opens the preview of the last reading', async () => {
    const {fixture, service, card} = await createPanel({});

    (card()?.querySelector('.dataset-title') as HTMLButtonElement).click();
    fixture.detectChanges();

    const facts = fixture.nativeElement.querySelector('.source-facts').textContent;
    expect(facts).toContain('13459838');
    expect(facts).toContain('65 min');
    expect(facts).toContain('120 min');
    expect(service.getDataset).not.toHaveBeenCalled();
  });

  it('hides the card when the source state cannot be read', async () => {
    const {fixture, card} = await createPanel({getSourceStatus: vi.fn(() => throwError(() => new Error('network')))});

    expect(card()).toBeNull();
    expect(fixture.componentInstance.trackedSourceCount).toBe(0);
  });

  it('refreshes the card once the first step of a full run is done', async () => {
    vi.useFakeTimers();
    try {
      const runs = [
        {id: 9, status: 'RUNNING', operation: 'SCRAPE_ALL', scope: null, currentStep: 0, totalSteps: 14},
        {id: 9, status: 'RUNNING', operation: 'SCRAPE_ALL', scope: null, currentStep: 1, totalSteps: 14},
        {id: 9, status: 'RUNNING', operation: 'SCRAPE_ALL', scope: null, currentStep: 2, totalSteps: 14}
      ];
      let read = 0;
      const {hangarApi} = await createPanel({}, {
        getCurrentCatalogSync: vi.fn(() => of({data: runs[Math.min(read++, runs.length - 1)]}))
      });
      expect(hangarApi.getSourceStatus).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(2500);
      expect(hangarApi.getSourceStatus).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(2500);
      expect(hangarApi.getSourceStatus).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('UexCacheManagementComponent conflict recovery', () => {
  it('retries only the failed read and prevents concurrent reads', async () => {
    const retry = new Subject<any>();
    const service = {
      listDatasets: vi.fn(() => of({data: []})),
      getCurrentCatalogSync: vi.fn(() => of({data: {id: 7, status: 'WAITING_FOR_REVIEW', operation: 'SCRAPE_ALL'}})),
      getCatalogConflicts: vi.fn().mockReturnValueOnce(throwError(() => new Error('network'))).mockReturnValue(retry),
      scrapeAllCatalogSources: vi.fn(),
      scrapeAndMapCatalogScope: vi.fn(),
      resolveCatalogConflict: vi.fn()
    };
    await TestBed.configureTestingModule({imports: [UexCacheManagementComponent], providers: [provideRouter([]), {provide: UexDatasetService, useValue: service}, {provide: ExecutiveHangarApiService, useValue: {getSourceStatus: vi.fn(() => of({data: null})), syncFromSource: vi.fn()}}]}).compileComponents();
    const fixture = TestBed.createComponent(UexCacheManagementComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Impossible');
    const button = [...fixture.nativeElement.querySelectorAll('button')].find((element: any) => element.textContent.includes('Réessayer')) as HTMLButtonElement;
    button.click();
    fixture.componentInstance.loadCatalogConflicts();
    expect(service.getCatalogConflicts).toHaveBeenCalledTimes(2);
    retry.next({data: []});
    retry.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.conflictsError).toBe('');
    expect(fixture.nativeElement.textContent).toContain('Aucune variante à afficher');
    expect(service.scrapeAllCatalogSources).not.toHaveBeenCalled();
    expect(service.scrapeAndMapCatalogScope).not.toHaveBeenCalled();
    expect(service.resolveCatalogConflict).not.toHaveBeenCalled();
  });
});
