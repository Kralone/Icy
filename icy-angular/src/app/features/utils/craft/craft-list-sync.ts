import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/services/auth/auth.service';
import { CraftAccountListDto, CraftService } from '../../../core/services/craft/craft.service';
import { WebSocketService } from '../../../core/services/websocket/websocket.service';
import { CraftChoices, CraftListEntry } from './craft.model';

export interface CraftListState {
  entries: CraftListEntry[];
  choices: CraftChoices;
}

/**
 * Liste de fabrication d'un membre connecté : enregistrée sur son compte, partagée entre ses écrans et Icy Companion.
 *
 * La page applique chaque geste tout de suite ; ce service l'envoie au serveur, un geste à la fois et dans l'ordre,
 * puis rend la liste du serveur une fois le dernier geste parti. Un visiteur sans compte n'y passe jamais :
 * sa liste reste dans son navigateur.
 */
@Injectable()
export class CraftListSync implements OnDestroy {
  private readonly craft = inject(CraftService);
  private readonly auth = inject(AuthService);
  private readonly webSocket = inject(WebSocketService);

  /** Vrai quand la liste affichée est celle du compte ; faux pour un visiteur ou une session perdue. */
  readonly onAccount = signal(false);

  private apply: (state: CraftListState) => void = () => undefined;
  private version = -1;
  /** Gestes envoyés ou en attente : tant qu'il en reste, une liste reçue est plus ancienne que l'écran. */
  private pending = 0;
  private queue: Promise<void> = Promise.resolve();
  private updates?: Subscription;
  private stopped = false;

  /**
   * Passe sur la liste du compte si un membre est connecté. À sa première connexion, la liste tenue jusque-là
   * dans le navigateur est reprise ; ensuite celle du compte fait foi.
   */
  async start(local: CraftListState, apply: (state: CraftListState) => void): Promise<void> {
    this.apply = apply;
    if (!this.auth.hasToken()) return;
    try {
      let list = await firstValueFrom(this.craft.getList());
      if (!list.saved && (local.entries.length || Object.keys(local.choices).length)) {
        list = await firstValueFrom(this.craft.importList(local.entries, { ...local.choices }));
      }
      if (this.stopped) return;
      this.onAccount.set(true);
      this.adopt(list);
      this.updates = this.webSocket.watchCraftList(this.auth.getUserIdFromToken()).subscribe(() => this.refresh());
    } catch {
      // Session perdue ou serveur injoignable : la page garde la liste du navigateur.
    }
  }

  setCount(planId: string, count: number): void {
    this.send(() => this.craft.setListCount(planId, count));
  }

  setChoice(planId: string, included: boolean[] | null): void {
    this.send(() => this.craft.setListChoice(planId, included));
  }

  clear(): void {
    this.send(() => this.craft.clearList());
  }

  ngOnDestroy(): void {
    this.stopped = true;
    this.updates?.unsubscribe();
  }

  private send(request: () => Observable<CraftAccountListDto>): void {
    if (!this.onAccount()) return;
    this.pending++;
    this.queue = this.queue.then(async () => {
      let list: CraftAccountListDto | null = null;
      let failure: unknown = null;
      try {
        list = await firstValueFrom(request());
      } catch (error) {
        failure = error;
      }
      this.pending--;
      if (list) this.adopt(list);
      else await this.recover(failure);
    });
  }

  /** Un geste refusé : l'écran reprend la liste du serveur. Sans session, la page repasse sur le navigateur. */
  private async recover(failure: unknown): Promise<void> {
    if (failure instanceof HttpErrorResponse && failure.status === 401) {
      this.leaveAccount();
      return;
    }
    this.version = -1;
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    if (this.pending || this.stopped || !this.onAccount()) return;
    try {
      this.adopt(await firstValueFrom(this.craft.getList()));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) this.leaveAccount();
    }
  }

  private leaveAccount(): void {
    this.onAccount.set(false);
    this.updates?.unsubscribe();
  }

  private adopt(list: CraftAccountListDto): void {
    if (this.stopped || this.pending || list.version <= this.version) return;
    this.version = list.version;
    this.apply({ entries: list.entries ?? [], choices: list.choices ?? {} });
  }
}
