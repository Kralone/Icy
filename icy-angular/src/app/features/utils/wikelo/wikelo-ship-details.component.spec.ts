import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WikeloShip, WikeloShipEquipmentItem, WikeloShipIngredient } from '../../../model/wikelo-ship.model';
import { craftDuration, weaponDetailLabel, WikeloShipDetailsComponent } from './wikelo-ship-details.component';

const baseShip = {
  id: 7, shipName: 'Tiburon Wikelo War Special', costText: '11 × Metamaterial Test #173 | 11 × Metamaterial Test #188',
  componentsText: 'Component: 2 × Tempest | Weapon: 4 × C-07T Cannon'
} as WikeloShip;

const metamaterial: WikeloShipIngredient = {
  name: 'Metamaterial Test #188', quantity: '11', uuid: 'meta-188',
  craft: { craftSeconds: 70, slots: [
    { name: 'Substrate', options: [{ name: 'Savrilium', quantity: '10 SCU', kind: 'resource', minQuality: 600, imageUrl: 'https://media.example/savrilium.png' }] },
    { name: 'Lattice', options: [
      { name: 'Elespo', quantity: '4 SCU', kind: 'resource' },
      { name: 'Valakkar Fang (Apex)', quantity: '4', kind: 'item' }
    ] }
  ] }
};

const tempest: WikeloShipEquipmentItem = {
  uuid: 'tempest', name: 'Tempest', quantity: 2, category: 'COMPONENT', type: 'Cooler', size: 3, grade: 'B',
  itemClass: 'Military', manufacturer: 'Aegis Dynamics', sourceUrl: 'https://api.star-citizen.wiki/items/tempest',
  stats: { coolantGeneration: 56, powerUsage: 5, mass: 1900, unknownKey: 12 }, imageUrl: 'https://media.example/tempest.png'
};
const cannon: WikeloShipEquipmentItem = {
  uuid: 'c07t', name: 'C-07T Cannon', quantity: 4, category: 'WEAPON', type: 'WeaponGun', size: 7,
  detail: 'Ballistic Cannon', stats: { damagePerShot: 9936, fireRate: 35, range: 9097 }
};

describe('Wikelo ship exchange details', () => {
  let fixture: ComponentFixture<WikeloShipDetailsComponent>;
  let component: WikeloShipDetailsComponent;
  const render = (ship: WikeloShip) => {
    fixture = TestBed.createComponent(WikeloShipDetailsComponent);
    fixture.componentRef.setInput('ship', ship);
    fixture.detectChanges();
    component = fixture.componentInstance;
    return fixture.nativeElement as HTMLElement;
  };
  const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const texts = (elements: NodeListOf<Element> | undefined) => Array.from(elements ?? []).map(text);

  it('falls back to the published texts when no structured detail is available', () => {
    const element = render(baseShip);
    expect(component.ingredients()).toEqual([
      { name: 'Metamaterial Test #173', quantity: '11 ×', imageUrl: '/assets/images/wikelo/metamaterial-test-173.webp', craft: null },
      { name: 'Metamaterial Test #188', quantity: '11 ×', imageUrl: '/assets/images/wikelo/metamaterial-test-188.webp', craft: null }
    ]);
    expect(element.querySelector('.craft')).toBeNull();
    const group = component.equipmentGroups()[0];
    expect(group.title).toBeNull();
    expect(group.items.map(item => [item.typeLabel, item.name, item.quantity])).toEqual([
      ['Composant', 'Tempest', '2 ×'], ['Arme', 'C-07T Cannon', '4 ×']
    ]);
    // Sans caractéristiques, la carte n'est pas un bouton : rien à ouvrir.
    expect(element.querySelector('button.equipment-card')).toBeNull();
  });

  it('gives a metamaterial its bundled picture only when the catalogue has none', () => {
    const src = (item: Element) => item.querySelector('.ingredient-main img')?.getAttribute('src') ?? null;
    const known = { ...metamaterial, uuid: '6a0f515c-5c09-43a0-b8c7-27fab55301d9' };
    const fromCatalogue = { ...known, imageUrl: 'https://media.example/meta-188.png' };
    const other = { name: 'Wikelo Favor', quantity: '50', uuid: 'favor' };
    const element = render({ ...baseShip, ingredients: [known, fromCatalogue, other] });
    expect(Array.from(element.querySelectorAll('.ingredient')).map(src)).toEqual([
      '/assets/images/wikelo/metamaterial-test-188.webp', 'https://media.example/meta-188.png', null]);

    // Offre publiée avant l'ajout des identifiants : le nom exact suffit, un nom voisin non.
    const legacy = render({ ...baseShip, costText: '11 × Metamaterial Test #173 | 2 × Metamaterial Test #1730' });
    expect(Array.from(legacy.querySelectorAll('.ingredient')).map(src)).toEqual([
      '/assets/images/wikelo/metamaterial-test-173.webp', null]);
  });

  it('shows no counter beside the section titles', () => {
    const element = render({ ...baseShip, ingredients: [metamaterial], equipment: [tempest, cannon] });
    expect(texts(element.querySelectorAll('h4'))).toEqual(['Ingrédients', 'Équipement inclus']);
  });

  it('shows the craft of a metamaterial with quality, totals and alternatives kept apart', () => {
    const element = render({ ...baseShip, ingredients: [{ name: 'Wikelo Favor', quantity: '50' }, metamaterial] });
    const [favor, meta] = component.ingredients();
    expect(favor).toEqual({ name: 'Wikelo Favor', quantity: '50 ×', imageUrl: null, craft: null });
    expect(meta.craft?.duration).toBe('1 min 10 s');
    expect(meta.craft?.slots[0].options[0]).toEqual({
      name: 'Savrilium', quantity: '10 SCU', total: 'Total : 110 SCU', minQuality: 600,
      imageUrl: 'https://media.example/savrilium.png', icon: 'ore'
    });
    expect(meta.craft?.slots[1].options.map(option => [option.name, option.quantity, option.total, option.icon])).toEqual([
      ['Elespo', '4 SCU', 'Total : 44 SCU', 'ore'], ['Valakkar Fang (Apex)', '4 ×', 'Total : 44', 'item']
    ]);
    const slots = element.querySelectorAll('.craft-slot');
    expect(text(slots[0])).toContain('Qualité min. 600');
    expect(slots[0].querySelector('.slot-choice')).toBeNull();
    expect(text(slots[1].querySelector('.slot-name'))).toBe('Lattice un seul au choix');
    expect(slots[1].querySelectorAll('.slot-or').length).toBe(1);
    expect(element.querySelector<HTMLImageElement>('.material img')?.src).toBe('https://media.example/savrilium.png');
  });

  it('describes each component with its real type, size, grade and class', () => {
    const element = render({ ...baseShip, equipment: [tempest, cannon] });
    expect(component.equipmentGroups().map(group => group.title)).toEqual(['Composants', 'Armement']);
    const cards = element.querySelectorAll('.equipment-card');
    expect(text(cards[0].querySelector('.equipment-type'))).toBe('Refroidisseur');
    expect(texts(cards[0].querySelectorAll('.badges > span'))).toEqual(['Taille 3', 'Grade B', 'Militaire']);
    expect(cards[0].querySelector<HTMLImageElement>('img')?.src).toBe('https://media.example/tempest.png');
    expect(text(cards[1].querySelector('.equipment-type'))).toBe('Arme · Canon balistique');
    // La source ne classe pas les armes : aucun grade ni classe n'est affiché pour elles.
    expect(texts(cards[1].querySelectorAll('.badges > span'))).toEqual(['Taille 7']);
    expect(cards[1].querySelector('img')).toBeNull();
  });

  it('opens the stats on hover and pins them on click, with the source link', () => {
    const element = render({ ...baseShip, equipment: [tempest, cannon] });
    const card = element.querySelector<HTMLButtonElement>('button.equipment-card')!;
    card.dispatchEvent(new Event('mouseenter'));
    fixture.detectChanges();
    let panel = element.querySelector('.stats-panel');
    expect(texts(panel?.querySelectorAll('dt'))).toEqual(['Production de refroidissement', 'Consommation d’énergie', 'Masse']);
    expect(texts(panel?.querySelectorAll('dd')).map(value => value.replace(/\s/g, ' '))).toEqual(['56', '5', '1 900 kg']);
    expect(panel?.querySelector('a')).toBeNull();
    card.dispatchEvent(new Event('mouseleave'));
    fixture.detectChanges();
    expect(element.querySelector('.stats-panel')).toBeNull();

    card.click();
    fixture.detectChanges();
    card.dispatchEvent(new Event('mouseleave'));
    fixture.detectChanges();
    panel = element.querySelector('.stats-panel');
    expect(card.getAttribute('aria-expanded')).toBe('true');
    expect(panel?.querySelector('a')?.getAttribute('href')).toBe('https://api.star-citizen.wiki/items/tempest');

    document.body.click();
    fixture.detectChanges();
    expect(element.querySelector('.stats-panel')).toBeNull();
  });

  it('closes the pinned stats with Escape without letting the page collapse the card', () => {
    const element = render({ ...baseShip, equipment: [tempest] });
    const card = element.querySelector<HTMLButtonElement>('button.equipment-card')!;
    card.click();
    fixture.detectChanges();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    const stop = vi.spyOn(event, 'stopPropagation');
    card.dispatchEvent(event);
    fixture.detectChanges();
    expect(stop).toHaveBeenCalled();
    expect(element.querySelector('.stats-panel')).toBeNull();
  });

  it('keeps a click inside the pinned stats from reaching the exchange card', () => {
    const element = render({ ...baseShip, equipment: [tempest] });
    element.querySelector<HTMLButtonElement>('button.equipment-card')!.click();
    fixture.detectChanges();
    // La carte de l'échange se replie sur un clic hors bouton ou lien : celui-ci ne doit pas lui parvenir.
    const cardClick = vi.fn();
    element.addEventListener('click', cardClick);
    element.querySelector<HTMLElement>('.stats-panel dd')!.click();
    fixture.detectChanges();
    expect(cardClick).not.toHaveBeenCalled();
    expect(element.querySelector('.stats-panel')).not.toBeNull();
  });

  it('stays open while its own content scrolls and closes when the page scrolls', () => {
    const element = render({ ...baseShip, equipment: [tempest] });
    element.querySelector<HTMLButtonElement>('button.equipment-card')!.click();
    fixture.detectChanges();
    element.querySelector('.stats-panel')!.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(element.querySelector('.stats-panel')).not.toBeNull();
    document.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(element.querySelector('.stats-panel')).toBeNull();
  });

  it('never lets the stats grow past the room left on the side where they open', () => {
    const element = render({ ...baseShip, equipment: [tempest] });
    const card = element.querySelector<HTMLButtonElement>('button.equipment-card')!;
    const rect = (top: number, bottom: number) => ({ top, bottom, left: 20, right: 320, width: 300, height: bottom - top, x: 20, y: top, toJSON: () => ({}) });
    const height = vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
    // Fenêtre basse : 280 px sous la carte contre 250 au-dessus, la fiche s'ouvre dessous et s'y limite.
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(rect(250, 320));
    card.dispatchEvent(new Event('mouseenter'));
    expect(component.panelPosition()).toEqual({ left: 20, width: 300, maxHeight: 264, top: 328, bottom: null });
    card.dispatchEvent(new Event('mouseleave'));
    // Carte en bas d'écran : la fiche s'ouvre au-dessus, plafonnée à 420 px.
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(rect(500, 570));
    card.dispatchEvent(new Event('mouseenter'));
    expect(component.panelPosition()).toEqual({ left: 20, width: 300, maxHeight: 420, top: null, bottom: 108 });
    height.mockRestore();
  });

  it('keeps unknown weapon families and durations honest', () => {
    expect(weaponDetailLabel('Laser Repeater')).toBe('Répétiteur laser');
    expect(weaponDetailLabel('Mass Driver Cannon')).toBe('Mass Driver Cannon');
    expect(weaponDetailLabel(undefined)).toBeNull();
    expect(craftDuration(70)).toBe('1 min 10 s');
    expect(craftDuration(3600)).toBe('1 h');
    expect(craftDuration(0)).toBeNull();
  });
});
