import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { coreTestProviders } from '@testing/test-providers';
import { VERSION_CHECK_INTERVAL_MS, VERSION_CHECK_TIMEOUT_MS, VersionService } from './version.service';

describe('VersionService', () => {
  let service: VersionService;
  let http: HttpTestingController;
  let visibility: DocumentVisibilityState;
  let updates: number;

  const isVersionCall = (req: { url: string }) => req.url.startsWith('/assets/version.json?t=');
  const pending = () => http.match(isVersionCall);
  const answer = (hash: string) => http.expectOne(isVersionCall).flush({ hash });
  const setVisibility = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    TestBed.configureTestingModule({ providers: coreTestProviders });
    service = TestBed.inject(VersionService);
    http = TestBed.inject(HttpTestingController);
    updates = 0;
    service.updateDetected$.subscribe(() => updates++);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lit la version au démarrage, puis une fois toutes les 10 minutes', () => {
    service.initVersionCheck();
    answer('a');

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS - 1);
    expect(pending().length).toBe(0);

    vi.advanceTimersByTime(1);
    answer('a');

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('a');
    expect(updates).toBe(0);
  });

  it('ne démarre qu\'une fois', () => {
    service.initVersionCheck();
    service.initVersionCheck();
    expect(pending().length).toBe(1);
  });

  it('signale une nouvelle version une seule fois', () => {
    service.initVersionCheck();
    answer('a');

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('b');
    expect(updates).toBe(1);

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('b');
    expect(updates).toBe(1);
  });

  it('ne vérifie rien quand l\'onglet est en arrière-plan', () => {
    service.initVersionCheck();
    answer('a');

    setVisibility('hidden');
    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS * 6);
    expect(pending().length).toBe(0);
  });

  it('vérifie au retour sur l\'onglet après une longue absence', () => {
    service.initVersionCheck();
    answer('a');

    setVisibility('hidden');
    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS * 6);
    setVisibility('visible');
    vi.advanceTimersByTime(0);
    answer('b');
    expect(updates).toBe(1);

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('b');
  });

  it('ne relance pas d\'appel sur des allers-retours rapides', () => {
    service.initVersionCheck();
    answer('a');

    for (let i = 0; i < 8; i++) {
      vi.advanceTimersByTime(60 * 1000);
      setVisibility('hidden');
      setVisibility('visible');
      vi.advanceTimersByTime(0);
      expect(pending().length).toBe(0);
    }

    vi.advanceTimersByTime(2 * 60 * 1000);
    answer('a');
  });

  it('continue après plusieurs erreurs réseau de suite', () => {
    service.initVersionCheck();
    answer('a');

    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
      http.expectOne(isVersionCall).error(new ProgressEvent('error'));
    }
    expect(updates).toBe(0);

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('b');
    expect(updates).toBe(1);
  });

  it('reprend la lecture de référence si la première a échoué', () => {
    service.initVersionCheck();
    http.expectOne(isVersionCall).error(new ProgressEvent('error'));

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('a');
    expect(updates).toBe(0);

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    answer('b');
    expect(updates).toBe(1);
  });

  it('abandonne une vérification sans réponse et planifie la suivante', () => {
    service.initVersionCheck();
    answer('a');

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    const stuck = http.expectOne(isVersionCall);
    vi.advanceTimersByTime(VERSION_CHECK_TIMEOUT_MS);
    expect(stuck.cancelled).toBe(true);

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS - VERSION_CHECK_TIMEOUT_MS);
    answer('a');
  });

  it('ignore une réponse sans hash', () => {
    service.initVersionCheck();
    answer('a');

    vi.advanceTimersByTime(VERSION_CHECK_INTERVAL_MS);
    http.expectOne(isVersionCall).flush({});
    expect(updates).toBe(0);
  });
});
