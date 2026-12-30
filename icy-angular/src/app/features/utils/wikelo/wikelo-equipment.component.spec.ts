import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { WikeloComponent } from './wikelo.component';
import { WikeloEquipment } from '../../../model/wikelo-equipment.model';
import { WikeloService } from '../../../core/services/wikelo/wikelo.service';
import { UserService } from '../../../core/services/user/user.service';
import { ShipService } from '../../../core/services/ship/ship.service';
import { GoalService } from '../../../core/services/goal/goal.service';
import { AuthService } from '../../../core/services/auth/auth.service';

const armor: WikeloEquipment = {
  id: 1, name: 'Ana Arms Endro', family: 'ARMOR', manufacturer: null,
  description: "Type d'article : Armure Lourde\nRéduction des dégâts : 40%\n\nCette armure comporte des crocs.",
  imageUrl: null, sourceUrl: null,
  recipes: [{id: 'ana-bundle', name: 'Ana armor set', reputation: 'None', sourceUrl: 'https://example.invalid/source', sourceVersion: null,
    ingredients: [{name: 'Carinite', quantity: '3 SCU'}],
    rewards: [{name: 'Ana Arms Endro', quantity: '1'}, {name: 'Ana Helmet Endro', quantity: '1'}]}]
};

describe('Wikelo equipment detail rendering', () => {
  it('shows the entire recipe reward set alongside its cost and visual specifications', async () => {
    await TestBed.configureTestingModule({
      imports: [WikeloComponent],
      providers: [provideRouter([]), provideNoopAnimations(),
        {provide: WikeloService, useValue: {getShips: () => of({data: []}), getEquipment: () => of({data: [armor]})}},
        {provide: ShipService, useValue: {getAllShips: () => of({data: []})}},
        {provide: UserService, useValue: {}}, {provide: GoalService, useValue: {}},
        {provide: AuthService, useValue: {hasToken: () => false}}
      ]
    }).compileComponents();
    await TestBed.inject(Router).navigate([], {queryParams: {view: 'armor'}});
    const fixture = TestBed.createComponent(WikeloComponent);
    fixture.detectChanges();
    // Une armure se présente par set : « Ana Arms Endro » appartient au set « Ana Endro ».
    expect(fixture.nativeElement.querySelector('.armor-set .card-head strong')?.textContent).toContain('Ana Endro');
    fixture.componentInstance.toggleArmorSet('ana|endro');
    fixture.detectChanges();
    // Aucune image du set ni de son modèle : l'enseigne de l'Emporium tient lieu de visuel.
    expect(fixture.nativeElement.querySelector('.armor-set .card-visual img.generic')).not.toBeNull();
    const detail = fixture.nativeElement.querySelector('.fiche') as HTMLElement;
    expect(detail.querySelectorAll('.recipe-rewards li').length).toBe(2);
    expect(detail.querySelector('.recipe-cost')?.textContent).toContain('3 SCU');
    expect(detail.querySelector('.recipe-rewards')?.textContent).toContain('Ana Helmet Endro');
    expect(detail.querySelector('.recipe-reputation')?.textContent).toContain('Aucune');
    // Aucun gain annoncé par la source : rien n'est affiché, pas même un zéro.
    expect(detail.querySelector('.reputation-gain')).toBeNull();
    expect(detail.querySelector('.armor-piece__specs')?.textContent).toContain('40%');
    expect(detail.querySelector('.armor-piece__prose')?.textContent).toContain('Cette armure comporte des crocs.');
    expect(detail.querySelectorAll('a').length).toBe(0);
    expect(fixture.nativeElement.textContent).not.toContain('Conditions d’échange indisponibles');
    fixture.destroy();
  });

  it('shows the reputation each exchange gives, on equipment and on ships', async () => {
    const gaining = {...armor, recipes: [{...armor.recipes![0], reputation: 'Very Good Customer (340)', reputationGain: 25}]};
    const ship = {id: 7, shipName: 'Tiburon', costText: '11 × Metamaterial Test #188', reputationText: null, missionId: 'm',
      rewardUuid: 'u', sourceVersion: '5.0', reputationGain: 500};
    const silent = {...ship, id: 8, shipName: 'Golem', reputationGain: undefined};
    await TestBed.configureTestingModule({
      imports: [WikeloComponent],
      providers: [provideRouter([]), provideNoopAnimations(),
        {provide: WikeloService, useValue: {getShips: () => of({data: [ship, silent]}), getEquipment: () => of({data: [gaining]})}},
        {provide: ShipService, useValue: {getAllShips: () => of({data: []})}},
        {provide: UserService, useValue: {}}, {provide: GoalService, useValue: {}},
        {provide: AuthService, useValue: {hasToken: () => false}}
      ]
    }).compileComponents();
    await TestBed.inject(Router).navigate([], {queryParams: {view: 'armor'}});
    const fixture = TestBed.createComponent(WikeloComponent);
    fixture.detectChanges();
    fixture.componentInstance.toggleArmorSet('ana|endro');
    fixture.detectChanges();
    const heading = fixture.nativeElement.querySelector('.fiche .recipe-heading') as HTMLElement;
    expect(heading.querySelector('.reputation-gain b')?.textContent).toBe('+25');
    expect(heading.querySelector('.recipe-reputation')?.textContent).toContain('Réputation requise : Very Good Customer (340)');

    fixture.componentInstance.setView('ships');
    fixture.detectChanges();
    const cards = [...fixture.nativeElement.querySelectorAll('li.card--ship')] as HTMLElement[];
    expect(cards.map(card => card.querySelector('.card-gain')?.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['+500 réputation', undefined]);
    fixture.destroy();
  });
});
