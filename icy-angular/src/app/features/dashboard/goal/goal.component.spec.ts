import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GoalComponent } from './goal.component';
import {coreTestProviders} from '@testing/test-providers';
import { HttpTestingController } from '@angular/common/http/testing';

describe('GoalComponent', () => {
  let component: GoalComponent;
  let fixture: ComponentFixture<GoalComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GoalComponent],
      providers: coreTestProviders
    })
    .compileComponents();

    fixture = TestBed.createComponent(GoalComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows a compact pinned goal and reveals its details on demand', () => {
    const http = TestBed.inject(HttpTestingController);
    http.match(() => true).forEach(request => request.flush({
      id: 7, name: 'Stocker 10 000 SCU', description: 'Remplir le hangar de Lorville.', createdAt: '2026-09-01T10:00:00', completed: false,
      subGoals: [
        { id: 8, name: 'Quantanium', current: 500, target: 500, subGoals: [] },
        { id: 9, name: 'Laranite', current: 100, target: 400, subGoals: [] }
      ]
    }));
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Stocker 10 000 SCU');
    expect(element.textContent).toContain('1 étape terminée sur 2');
    expect(element.textContent).not.toContain('Remplir le hangar');
    expect(element.textContent).not.toContain('Laranite');

    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(element.textContent).toContain('Remplir le hangar');
    expect(element.textContent).toContain('Laranite');
  });

  const flushPinnedGoal = (extra: Record<string, unknown> = {}): HTMLElement => {
    TestBed.inject(HttpTestingController).match(() => true).forEach(request => request.flush({
      id: 7, name: 'Stocker 10 000 SCU', description: 'Remplir le hangar de Lorville.', createdAt: '2026-09-01T10:00:00', completed: false,
      subGoals: [{ id: 9, name: 'Laranite', current: 100, target: 400, subGoals: [] }],
      ...extra
    }));
    fixture.detectChanges();
    return fixture.nativeElement;
  };

  it('opens the details by default when the admin asked for it, and lets the member collapse them', () => {
    const element = flushPinnedGoal({ dashboardExpanded: true });
    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(element.textContent).toContain('Laranite');

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(element.textContent).not.toContain('Laranite');
  });

  it('toggles the details from a click anywhere on the card', () => {
    const element = flushPinnedGoal();
    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;

    element.querySelector<HTMLElement>('.goal-card h2')!.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(element.textContent).toContain('Laranite');

    element.querySelector<HTMLElement>('[role="progressbar"]')!.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the card as it is while the member selects text in it', () => {
    const element = flushPinnedGoal({ dashboardExpanded: true });
    const description = element.querySelector<HTMLElement>('.goal-details p')!;
    const range = document.createRange();
    range.selectNodeContents(description);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);

    description.click();
    fixture.detectChanges();
    expect(element.querySelector('button[aria-expanded]')!.getAttribute('aria-expanded')).toBe('true');
    getSelection()!.removeAllRanges();
  });
});
