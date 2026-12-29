import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { UtilsMenuComponent, placeToolGroups } from './utils-menu.component';
import { AuthService } from '../../../core/services/auth/auth.service';
import { coreTestProviders } from '@testing/test-providers';

describe('UtilsMenuComponent', () => {
  let fixture: ComponentFixture<UtilsMenuComponent>;

  async function render(presentation: 'member' | 'public'): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [UtilsMenuComponent],
      providers: [
        ...coreTestProviders,
        { provide: ActivatedRoute, useValue: { snapshot: { data: { presentation } } } },
        { provide: AuthService, useValue: { hasToken: () => presentation === 'member' } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(UtilsMenuComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function groups(element: HTMLElement): { title: string; links: string[] }[] {
    return Array.from(element.querySelectorAll('.tools-group')).map((group) => ({
      title: group.querySelector('.tools-group-title')?.textContent?.trim() ?? '',
      links: Array.from(group.querySelectorAll('a.tools-card')).map((link) => link.getAttribute('href') ?? '')
    }));
  }

  it('range les outils d’un membre en trois cadres, sans emplacement vide', async () => {
    const element = await render('member');

    expect(element.querySelector('.tools-title')?.textContent?.trim()).toBe('Centre d’opérations');
    expect(groups(element)).toEqual([
      { title: 'Industrie', links: ['/icy/outils/craft', '/icy/outils/ressources-minage'] },
      {
        title: 'Vaisseaux et équipement',
        links: ['/icy/outils/achat-vaisseaux', '/icy/outils/wikelo', '/icy/outils/executive-hangar']
      },
      { title: 'Outils internes', links: ['/icy/outils/fiches-minage', '/icy/outils/fiches-salvage'] }
    ]);
    for (const link of Array.from(element.querySelectorAll('a.tools-card'))) {
      expect(link.querySelector('.tools-card-icon svg path')).toBeTruthy();
      expect(link.querySelector('img')?.getAttribute('src')).toMatch(/^(https:\/\/|assets\/images\/)/);
    }
    expect(Array.from(element.querySelectorAll('.tools-grid > *')).every((child) => child.matches('a.tools-card'))).toBe(true);
    expect(
      Array.from(element.querySelectorAll<HTMLElement>('.tools-group')).map((group) =>
        ['--column', '--row', '--span'].map((name) => group.style.getPropertyValue(name)).join(' ')
      )
    ).toEqual(['1 1 1', '2 1 2', '1 2 1']);
  });

  it('range les cadres sur deux colonnes sans laisser de trou', () => {
    expect(placeToolGroups([2, 3, 2])).toEqual([
      { column: 1, row: 1, span: 1 },
      { column: 2, row: 1, span: 2 },
      { column: 1, row: 2, span: 1 }
    ]);
    // Page publique : le cadre de gauche s'étire sur la hauteur du cadre de droite.
    expect(placeToolGroups([2, 3])).toEqual([
      { column: 1, row: 1, span: 2 },
      { column: 2, row: 1, span: 2 }
    ]);
    expect(placeToolGroups([2, 3, 2, 2])).toEqual([
      { column: 1, row: 1, span: 1 },
      { column: 2, row: 1, span: 3 },
      { column: 1, row: 2, span: 1 },
      { column: 1, row: 3, span: 1 }
    ]);
    expect(placeToolGroups([4])).toEqual([{ column: 1, row: 1, span: 2 }]);
  });

  it('ne montre pas les outils internes sur la page publique', async () => {
    const element = await render('public');

    expect(element.querySelector('.tools-title')?.textContent?.trim()).toBe('Utilitaires');
    expect(element.querySelector('[data-testid="tools-rank"]')).toBeNull();
    expect(groups(element).map((group) => group.title)).toEqual(['Industrie', 'Vaisseaux et équipement']);
    expect(
      Array.from(element.querySelectorAll('a.tools-card')).map((link) => link.getAttribute('href'))
    ).toEqual([
      '/utilitaires/craft',
      '/utilitaires/ressources-minage',
      '/utilitaires/achat-vaisseaux',
      '/utilitaires/wikelo',
      '/utilitaires/executive-hangar'
    ]);
  });
});
