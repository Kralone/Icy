import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { BankAccess, BankEntry, ENTRY_KIND_LABELS, ENTRY_STATUS_LABELS, GuildBankService } from '../../core/services/bank/guild-bank.service';
import { formatAuec, serverMessage } from '../../core/services/mining/mining-session.service';
import { OperationIconComponent } from '../operations/briefing/operation-icon.component';
import { dayLabel } from './bank-charts';

export type RequestTab = 'pending' | 'history';
type Decision = { entry: BankEntry; action: 'approve' | 'reject' };

/**
 * Sorties d'argent de la banque : file des demandes en attente, approbation ou refus, historique.
 * Les boutons suivent les droits renvoyés par le serveur ; le serveur refait tous les contrôles
 * (officier ou admin, jamais le déclarant ni le bénéficiaire).
 */
@Component({
  selector: 'app-bank-approvals',
  standalone: true,
  imports: [FormsModule, OperationIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeDialogs()' },
  templateUrl: './bank-approvals.component.html',
  styleUrls: ['../utils/mining-sessions/mining-session-shared.css', './bank-approvals.component.css']
})
export class BankApprovalsComponent {
  private readonly bank = inject(GuildBankService);
  private readonly destroyRef = inject(DestroyRef);

  readonly requests = input.required<BankEntry[]>();
  readonly access = input.required<BankAccess>();
  /** Solde confirmé actuel, pour montrer le solde après chaque sortie. */
  readonly balance = input.required<number>();
  readonly tab = model<RequestTab>('pending');
  readonly changed = output<void>();

  readonly kindLabels = ENTRY_KIND_LABELS;
  readonly requestLabels = ENTRY_STATUS_LABELS;
  readonly formatAuec = formatAuec;
  readonly dayLabel = dayLabel;
  readonly dayTime = dayTime;

  readonly pendingRequests = computed(() => this.requests().filter(entry => entry.status === 'PENDING'));
  readonly decidedRequests = computed(() => this.requests().filter(entry => entry.status !== 'PENDING'));
  readonly decision = signal<Decision | null>(null);
  readonly saving = signal(false);
  readonly formError = signal('');
  decisionNote = '';

  /** Pourquoi le lecteur ne peut pas décider de cette demande ; vide s'il le peut. */
  decisionBlock(entry: BankEntry): string {
    const access = this.access();
    if (entry.recordedBy === access.me) return 'Vous avez déclaré cette sortie : un autre officier doit la valider.';
    if (!access.approve) return 'En attente d’un officier.';
    if (entry.userId === access.me) return 'Cet argent vous est destiné : un autre officier doit la valider.';
    return '';
  }

  /** Solde si la demande était approuvée maintenant. */
  balanceAfter(entry: BankEntry): number {
    return this.balance() + entry.signedAmount;
  }

  askDecision(entry: BankEntry, action: 'approve' | 'reject'): void {
    this.decisionNote = '';
    this.formError.set('');
    this.decision.set({ entry, action });
  }

  confirmDecision(): void {
    const decision = this.decision();
    if (!decision) return;
    const note = this.decisionNote.trim();
    if (decision.action === 'reject' && !note) { this.formError.set('Indiquez le motif du refus.'); return; }
    this.saving.set(true);
    this.formError.set('');
    const call = decision.action === 'approve' ? this.bank.approve(decision.entry.id, note || null) : this.bank.reject(decision.entry.id, note);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saving.set(false); this.decision.set(null); this.changed.emit(); },
      error: error => { this.saving.set(false); this.formError.set(serverMessage(error, 'La décision n’a pas pu être enregistrée.')); }
    });
  }

  withdraw(entry: BankEntry): void {
    this.saving.set(true);
    this.bank.withdraw(entry.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.saving.set(false); this.changed.emit(); },
      error: () => { this.saving.set(false); this.changed.emit(); }
    });
  }

  closeDialogs(): void {
    if (this.saving()) return;
    this.decision.set(null);
  }
}

/** « 5 déc. 2026, 16:40 » à partir d'une date-heure du serveur. */
function dayTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
