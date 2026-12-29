import { Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subject } from 'rxjs';
import { timeout } from 'rxjs/operators';

/** Délai entre deux vérifications, onglet visible. */
export const VERSION_CHECK_INTERVAL_MS = 10 * 60 * 1000;
/** Au-delà, une vérification sans réponse est abandonnée. */
export const VERSION_CHECK_TIMEOUT_MS = 30 * 1000;

@Injectable({ providedIn: 'root' })
export class VersionService {
  // URL vers le fichier généré
  private VERSION_URL = '/assets/version.json';

  // Hash de la version chargée par cet onglet
  private localHash: string | null = null;

  private started = false;
  private checking = false;
  private lastCheckAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  // Subject pour notifier le composant qu'une update est là
  private updateDetectedSubject = new Subject<void>();
  updateDetected$ = this.updateDetectedSubject.asObservable();

  constructor(
    private http: HttpClient,
    private ngZone: NgZone
  ) {}

  public initVersionCheck() {
    if (this.started || typeof document === 'undefined') return;
    this.started = true;

    this.ngZone.runOutsideAngular(() => {
      // Onglet masqué : aucune vérification. Au retour, elle part seulement si la dernière est trop ancienne.
      document.addEventListener('visibilitychange', () => this.scheduleNextCheck());
      // La première lecture donne la version de référence, même si l'onglet s'ouvre en arrière-plan.
      this.check();
    });
  }

  private scheduleNextCheck() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.checking || document.visibilityState === 'hidden') return;

    const wait = Math.max(0, this.lastCheckAt + VERSION_CHECK_INTERVAL_MS - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.check();
    }, wait);
  }

  private check() {
    this.checking = true;
    this.lastCheckAt = Date.now();

    // Ajout d'un timestamp (?t=...) pour éviter le cache navigateur sur ce fichier précis
    this.http.get<{ hash?: unknown }>(`${this.VERSION_URL}?t=${this.lastCheckAt}`)
      .pipe(timeout(VERSION_CHECK_TIMEOUT_MS))
      .subscribe({
        next: (data) => this.handleVersion(data?.hash),
        // Une erreur ne coupe pas le suivi : la vérification suivante est planifiée comme les autres.
        error: (err) => console.warn('⚠️ Vérification de version impossible', err)
      })
      .add(() => {
        this.checking = false;
        this.scheduleNextCheck();
      });
  }

  private handleVersion(hash: unknown) {
    if (typeof hash !== 'string' || !hash) return;

    if (this.localHash === null) {
      this.localHash = hash;
      console.log(`🔹 [System] Version actuelle chargée : ${this.localHash}`);
      return;
    }
    if (hash === this.localHash) return;

    console.log('🚀 [System] Nouvelle version détectée !');
    // On évite de spammer si la version a déjà été détectée mais pas refresh
    this.localHash = hash;
    this.ngZone.run(() => this.updateDetectedSubject.next());
  }
}
