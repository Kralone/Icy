import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Goal } from '../../../model/goal.model';
import { GoalService } from '../../../core/services/goal/goal.service';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LoadingOverlayComponent } from '../../../shared/loading-overlay/loading-overlay.component';
import { WebSocketService } from '../../../core/services/websocket/websocket.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-dashboard-goal',
  standalone: true,
  imports: [CommonModule, RouterLink, LoadingOverlayComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './goal.component.html',
  styleUrl: './goal.component.css',
})
export class GoalComponent implements OnInit, OnDestroy {
  goals: Goal[] = [];
  isLoading = true;
  /**
   * Choix du membre pendant sa visite (déplié ou replié), par objectif. Sans choix, le réglage de l'admin
   * (`dashboardExpanded`) décide ; le choix du membre survit aux mises à jour en direct.
   */
  private readonly openOverrides = new Map<number, boolean>();
  animatedProgressById: Record<number, number> = {};
  private goalUpdatesSubscription?: Subscription;

  constructor(private goalService: GoalService, private wsService: WebSocketService) {}

  ngOnInit(): void {
    this.loadPinnedGoal();
    this.wsService.connectGoalUpdates();
    this.goalUpdatesSubscription = this.wsService.listenForGoalUpdates().subscribe(() => {
      this.loadPinnedGoal(false, true);
    });
  }

  ngOnDestroy(): void {
    this.goalUpdatesSubscription?.unsubscribe();
    this.wsService.disconnectGoalUpdates();
  }

  private loadPinnedGoal(showLoader = true, fromWebSocket = false): void {
    if (showLoader) {
      this.isLoading = true;
    }

    this.goalService.getPinnedGoal().subscribe({
      next: (goal) => {
        this.goals = goal ? [goal] : [];
        if (fromWebSocket) {
          this.updateAnimatedProgressTargets();
        } else {
          this.initializeAnimatedProgress();
        }
        if (showLoader) {
          this.isLoading = false;
        }
      },
      error: () => {
        this.goals = [];
        if (showLoader) {
          this.isLoading = false;
        }
      }
    });
  }

  calculateProgress(goal: Goal): number {
    if (!goal) return 0;
    const total = this.getTotalProgress(goal);
    if (total.target === 0) return 0;
    return Math.min(Math.max((total.current / total.target) * 100, 0), 100);
  }

  isDone(goal: Goal): boolean {
    if ((goal as any).completed !== undefined) return !!(goal as any).completed;
    if (!goal) return false;
    const total = this.getTotalProgress(goal);
    if (total.target <= 0) return false;
    return total.current >= total.target;
  }

  getAnimatedProgress(goal: Goal): number {
    if (!goal) return 0;
    if (this.animatedProgressById[goal.id] === undefined) {
      return this.calculateProgress(goal);
    }
    return this.animatedProgressById[goal.id];
  }

  getAnimatedLabelLeft(goal: Goal): number {
    const value = this.getAnimatedProgress(goal);
    if (value <= 6) return 0;
    if (value >= 94) return 100;
    return value;
  }

  getAnimatedLabelAlign(goal: Goal): 'left' | 'center' | 'right' {
    const value = this.getAnimatedProgress(goal);
    if (value <= 6) return 'left';
    if (value >= 94) return 'right';
    return 'center';
  }

  visibleSubGoals(goal: Goal): Goal[] {
    if (!goal.subGoals) return [];
    const sorted = [...goal.subGoals].sort((a, b) => {
      const aDone = this.isDone(a);
      const bDone = this.isDone(b);
      if (aDone !== bDone) return aDone ? 1 : -1;
      return this.calculateProgress(b) - this.calculateProgress(a);
    });
    return sorted;
  }

  doneSubGoals(goal: Goal): number {
    return (goal.subGoals ?? []).filter(sub => this.isDone(sub)).length;
  }

  isOpen(goal: Goal): boolean {
    return this.openOverrides.get(goal.id) ?? !!goal.dashboardExpanded;
  }

  toggleDetails(goal: Goal): void {
    this.openOverrides.set(goal.id, !this.isOpen(goal));
  }

  /**
   * Un clic n'importe où sur la carte déplie ou replie. Un lien garde son action, et le clic qui termine
   * une sélection de texte à la souris ne replie pas la carte.
   */
  onCardClick(event: MouseEvent, goal: Goal): void {
    const target = event.target as Element | null;
    const card = event.currentTarget as Element | null;
    if (!target?.closest('.goal-toggle')) {
      if (target?.closest('a, input, select, textarea, button')) return;
      // Le second clic d'un double-clic sélectionne un mot : il doit rouvrir ce que le premier a replié.
      const selection = event.detail > 1 ? null : globalThis.getSelection?.();
      if (selection && !selection.isCollapsed && card?.contains(selection.anchorNode)) return;
    }
    this.toggleDetails(goal);
  }

  getTotalProgress(goal: Goal): { current: number; target: number } {
    if (!goal) return { current: 0, target: 0 };
    if (!goal.subGoals?.length) {
      return { current: goal.current ?? 0, target: goal.target ?? 0 };
    }
    return goal.subGoals.reduce(
      (acc, child) => {
        const totals = this.getTotalProgress(child);
        return { current: acc.current + totals.current, target: acc.target + totals.target };
      },
      { current: 0, target: 0 }
    );
  }

  private initializeAnimatedProgress(): void {
    this.animatedProgressById = {};
    for (const goal of this.goals) {
      this.animatedProgressById[goal.id] = 0;
      requestAnimationFrame(() => {
        setTimeout(() => {
          this.animatedProgressById[goal.id] = this.calculateProgress(goal);
        }, 350);
      });
    }
  }

  private updateAnimatedProgressTargets(): void {
    for (const goal of this.goals) {
      const currentAnimated = this.animatedProgressById[goal.id];
      if (currentAnimated === undefined) {
        this.animatedProgressById[goal.id] = this.calculateProgress(goal);
        continue;
      }
      requestAnimationFrame(() => {
        this.animatedProgressById[goal.id] = this.calculateProgress(goal);
      });
    }
  }

  trackByGoalId(_: number, goal: Goal): number {
    return goal.id;
  }
}
