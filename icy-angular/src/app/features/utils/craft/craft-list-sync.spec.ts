import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { AuthService } from '../../../core/services/auth/auth.service';
import { CraftAccountListDto, CraftService } from '../../../core/services/craft/craft.service';
import { WebSocketService } from '../../../core/services/websocket/websocket.service';
import { CraftListState, CraftListSync } from './craft-list-sync';

const SWORD = 'b04aff42-d892-4ca9-991e-101c869a7caa';
const HELMET = '0d7c1d0e-52f3-4d8a-9a55-2a2b8a1d3c10';

function list(version: number, entries: Array<{ id: string; count: number }>, saved = version > 0): CraftAccountListDto {
  return { saved, version, entries, choices: {}, gathered: {} };
}

/** Laisse passer les réponses déjà disponibles et la file des gestes. */
const settle = async () => { for (let turn = 0; turn < 6; turn++) await Promise.resolve(); };

describe('Liste de fabrication du compte', () => {
  let craft: {
    getList: ReturnType<typeof vi.fn>; importList: ReturnType<typeof vi.fn>; setListCount: ReturnType<typeof vi.fn>;
    setListChoice: ReturnType<typeof vi.fn>; clearList: ReturnType<typeof vi.fn>;
  };
  let signedIn: boolean;
  let changed: Subject<void>;
  let connected: Subject<void>;
  let applied: CraftListState[];
  let sync: CraftListSync;

  beforeEach(() => {
    signedIn = true;
    changed = new Subject<void>();
    connected = new Subject<void>();
    applied = [];
    craft = {
      getList: vi.fn(() => of(list(0, []))),
      importList: vi.fn(),
      setListCount: vi.fn(),
      setListChoice: vi.fn(),
      clearList: vi.fn()
    };
    TestBed.configureTestingModule({
      providers: [
        CraftListSync,
        { provide: CraftService, useValue: craft },
        { provide: AuthService, useValue: { hasToken: () => signedIn, getUserIdFromToken: () => 'membre-1' } },
        { provide: WebSocketService, useValue: { watchCraftList: vi.fn(() => changed.asObservable()), watchConnections: vi.fn(() => connected.asObservable()) } }
      ]
    });
    sync = TestBed.inject(CraftListSync);
  });

  const start = (local: CraftListState = { entries: [], choices: {} }) => sync.start(local, (state) => applied.push(state));

  it('laisse la liste d’un visiteur dans son navigateur', async () => {
    signedIn = false;

    await start({ entries: [{ id: SWORD, count: 2 }], choices: {} });
    sync.setCount(SWORD, 3);

    expect(sync.onAccount()).toBe(false);
    expect(craft.getList).not.toHaveBeenCalled();
    expect(craft.setListCount).not.toHaveBeenCalled();
    expect(applied).toEqual([]);
  });

  it('reprend la liste du navigateur à la première connexion', async () => {
    craft.importList.mockReturnValue(of(list(1, [{ id: SWORD, count: 2 }])));

    await start({ entries: [{ id: SWORD, count: 2 }], choices: { [SWORD]: [true, false] } });

    expect(craft.importList).toHaveBeenCalledWith([{ id: SWORD, count: 2 }], { [SWORD]: [true, false] });
    expect(sync.onAccount()).toBe(true);
    expect(applied).toEqual([{ entries: [{ id: SWORD, count: 2 }], choices: {} }]);
  });

  it('affiche la liste du compte quand il en porte déjà une', async () => {
    craft.getList.mockReturnValue(of(list(4, [{ id: HELMET, count: 1 }])));

    await start({ entries: [{ id: SWORD, count: 9 }], choices: {} });

    expect(craft.importList).not.toHaveBeenCalled();
    expect(applied).toEqual([{ entries: [{ id: HELMET, count: 1 }], choices: {} }]);
  });

  it('garde la liste du navigateur quand la session est perdue', async () => {
    craft.getList.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

    await start({ entries: [{ id: SWORD, count: 2 }], choices: {} });

    expect(sync.onAccount()).toBe(false);
    expect(applied).toEqual([]);
  });

  it('envoie les gestes un par un, dans l’ordre, et ne rend que la dernière liste', async () => {
    await start();
    const first = new Subject<CraftAccountListDto>();
    const second = new Subject<CraftAccountListDto>();
    craft.setListCount.mockReturnValueOnce(first).mockReturnValueOnce(second);
    applied.length = 0;

    sync.setCount(SWORD, 1);
    sync.setCount(SWORD, 2);
    await settle();
    expect(craft.setListCount).toHaveBeenCalledTimes(1);

    first.next(list(1, [{ id: SWORD, count: 1 }]));
    first.complete();
    await settle();
    expect(craft.setListCount).toHaveBeenCalledTimes(2);
    expect(applied).toEqual([]);

    second.next(list(2, [{ id: SWORD, count: 2 }]));
    second.complete();
    await settle();
    expect(applied).toEqual([{ entries: [{ id: SWORD, count: 2 }], choices: {} }]);
  });

  it('relit la liste quand un autre écran la modifie', async () => {
    await start();
    craft.getList.mockReturnValue(of(list(7, [{ id: HELMET, count: 3 }])));
    applied.length = 0;

    changed.next();
    await settle();

    expect(applied).toEqual([{ entries: [{ id: HELMET, count: 3 }], choices: {} }]);
  });

  it('relit la liste après ses envois quand un autre écran l’a modifiée entre-temps', async () => {
    await start();
    const write = new Subject<CraftAccountListDto>();
    craft.setListCount.mockReturnValue(write);
    craft.getList.mockReturnValue(of(list(2, [{ id: SWORD, count: 1 }, { id: HELMET, count: 3 }])));
    craft.getList.mockClear();
    applied.length = 0;

    sync.setCount(SWORD, 1);
    await settle();
    changed.next();
    await settle();
    expect(craft.getList).not.toHaveBeenCalled();

    write.next(list(1, [{ id: SWORD, count: 1 }]));
    write.complete();
    await settle();

    expect(craft.getList).toHaveBeenCalledTimes(1);
    expect(applied.at(-1)).toEqual({ entries: [{ id: SWORD, count: 1 }, { id: HELMET, count: 3 }], choices: {} });
  });

  it('envoie au compte les gestes faits pendant le chargement de la liste', async () => {
    const loading = new Subject<CraftAccountListDto>();
    craft.getList.mockReturnValue(loading);
    craft.setListCount.mockReturnValue(of(list(5, [{ id: HELMET, count: 1 }, { id: SWORD, count: 2 }])));

    const started = start();
    sync.setCount(SWORD, 2);
    await settle();
    expect(craft.setListCount).not.toHaveBeenCalled();

    loading.next(list(4, [{ id: HELMET, count: 1 }]));
    loading.complete();
    await started;
    await settle();

    expect(craft.setListCount).toHaveBeenCalledWith(SWORD, 2);
    expect(applied).toEqual([{ entries: [{ id: HELMET, count: 1 }, { id: SWORD, count: 2 }], choices: {} }]);
  });

  it('oublie les gestes du chargement quand la page reste sur le navigateur', async () => {
    const loading = new Subject<CraftAccountListDto>();
    craft.getList.mockReturnValue(loading);

    const started = start();
    sync.setCount(SWORD, 2);
    loading.error(new HttpErrorResponse({ status: 401 }));
    await started;
    await settle();

    expect(sync.onAccount()).toBe(false);
    expect(craft.setListCount).not.toHaveBeenCalled();
  });

  it('relit la liste quand la connexion revient', async () => {
    await start();
    craft.getList.mockReturnValue(of(list(6, [{ id: HELMET, count: 2 }])));
    applied.length = 0;

    connected.next();
    await settle();

    expect(applied).toEqual([{ entries: [{ id: HELMET, count: 2 }], choices: {} }]);
  });

  it('ignore une liste plus ancienne que l’écran', async () => {
    craft.getList.mockReturnValue(of(list(5, [{ id: SWORD, count: 5 }])));
    await start();
    craft.getList.mockReturnValue(of(list(4, [{ id: SWORD, count: 4 }])));
    applied.length = 0;

    changed.next();
    await settle();

    expect(applied).toEqual([]);
  });

  it('reprend la liste du serveur quand un geste est refusé', async () => {
    await start();
    craft.setListCount.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    craft.getList.mockReturnValue(of(list(3, [{ id: HELMET, count: 1 }])));
    applied.length = 0;

    sync.setCount(SWORD, 1000);
    await settle();

    expect(sync.onAccount()).toBe(true);
    expect(applied).toEqual([{ entries: [{ id: HELMET, count: 1 }], choices: {} }]);
  });

  it('repasse sur le navigateur quand la session se perd en cours de route', async () => {
    await start();
    craft.clearList.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

    sync.clear();
    await settle();
    sync.setChoice(SWORD, null);
    await settle();

    expect(sync.onAccount()).toBe(false);
    expect(craft.setListChoice).not.toHaveBeenCalled();
  });
});
