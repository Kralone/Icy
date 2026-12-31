import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, ActivatedRoute } from '@angular/router';
import { DestroyRef } from '@angular/core';
import { of, throwError } from 'rxjs';
import { groupArmorSets, shipSizeLabel, WikeloComponent, wikeloSeries } from './wikelo.component';
import { WikeloEquipment } from '../../../model/wikelo-equipment.model';
import { WikeloShip } from '../../../model/wikelo-ship.model';
import { Ship } from '../../../model/ship.model';

const offer = { id: 1, shipName: 'Prospector', costText: '2,500 × Ore | 4 × Token', componentsText: 'Laser amélioré' } as WikeloShip;

describe('Wikelo catalogue', () => {
  let component: WikeloComponent;
  let response = of({ data: [offer] });
  let profileRoles: string[] = [];
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    response = of({ data: [offer] });
    profileRoles = [];
    component = new WikeloComponent(
      { getShips: () => response, getEquipment: () => of({data: []}) } as any,
      { getMyProfile: () => of({data: {roles: profileRoles}}), getAllUsers: () => of({data: []}) } as any,
      { getAllShips: () => of({data: []}) } as any, {} as any, { hasToken: () => true } as any,
      TestBed.inject(Router), TestBed.inject(ActivatedRoute), TestBed.inject(DestroyRef)
    );
    component.ships = [offer];
  });
  it('finds an exchange by a craft material or a detailed component', () => {
    const detailed = { ...offer, id: 2, shipName: 'Tiburon', componentsText: null,
      ingredients: [{ name: 'Metamaterial Test #173', quantity: '11', craft: { slots: [{ name: 'Substrate', options: [{ name: 'Savrilium', quantity: '10 SCU' }] }] } }],
      equipment: [{ name: 'FullBlock', quantity: 2, category: 'COMPONENT', type: 'Shield' }] } as WikeloShip;
    component.ships = [offer, detailed];
    component.searchTerm = 'savrilium';
    expect(component.filteredShips).toEqual([detailed]);
    component.searchTerm = 'fullblock';
    expect(component.filteredShips).toEqual([detailed]);
  });
  it('searches equipment without requiring French accents', () => {
    component.searchTerm = 'ameliore';
    expect(component.filteredShips).toEqual([offer]);
  });
  it('never substitutes specifications from a similarly named variant', () => {
    component.catalogShips = [{ name: 'Prospector Executive' } as Ship];
    expect(component.getCatalogShip('Prospector')).toBeNull();
    component.catalogShips.push({ name: 'Prospector', scu: 32 } as Ship);
    expect(component.getCatalogShip('prospector')?.scu).toBe(32);
  });
  it('shows the missing-image state instead of presenting the catalogue placeholder as a ship', () => {
    component.catalogShips = [{ name: 'Prospector', imageUrl: '/assets/images/catalog/catalog-fallback.svg' } as Ship];
    expect(component.getShipImage('Prospector')).toBeNull();
  });
  it('matches the catalog vehicle UUID even when the reward has a manufacturer prefix', () => {
    component.catalogShips = [
      { name: 'A2 Hercules Starlifter Wikelo War Special', externalId: 'a2', imageUrl: '/a2.webp' },
      { name: 'Prospector Wikelo Work Special', externalId: 'prospector' },
      { name: 'Zeus Mk II CL', externalId: 'zeus-cl' }
    ] as Ship[];
    expect(component.getCatalogShip('Crusader A2', 'a2')?.name).toBe('A2 Hercules Starlifter Wikelo War Special');
    expect(component.getShipImage('Crusader A2', 'a2')).toBe('/a2.webp');
    expect(component.getCatalogShip('Zeus Mk II CL', 'unknown-uuid')).toBeNull();
  });
  it('resolves military and stealth offers to their exact reward UUIDs', () => {
    component.catalogShips = [
      { name: 'F8C Lightning Wikelo War Special', externalId: 'war', imageUrl: '/war.webp' },
      { name: 'F8C Lightning Wikelo Sneak Special', externalId: 'sneak', imageUrl: '/sneak.webp' }
    ] as Ship[];
    expect(component.getShipImage('Anvil F8C Lightning Wikelo War Special', 'war')).toBe('/war.webp');
    expect(component.getShipImage('Anvil F8C Lightning Wikelo Sneak Special', 'sneak')).toBe('/sneak.webp');
    expect(component.getShipImage('F8C Lightning Wikelo Sneak Special', 'missing')).toBeNull();
  });
  it('opens separate recipes independently when they reward the same ship', () => {
    const first = {...offer, missionId: 'first', rewardUuid: 'prospector'};
    const second = {...offer, missionId: 'second', rewardUuid: 'prospector'};
    component.toggleDetails(component.offerKey(first));
    expect(component.isExpanded(component.offerKey(first))).toBe(true);
    expect(component.isExpanded(component.offerKey(second))).toBe(false);
  });
  it('does not remove special-edition suffixes or guess ambiguous manufacturer matches', () => {
    component.catalogShips = [{ name: 'MISC Prospector Wikelo Work Special', brand: { name: 'MISC' } }] as Ship[];
    expect(component.getCatalogShip('Prospector')).toBeNull();
    component.catalogShips = [
      { name: 'MISC Prospector', brand: { name: 'MISC' } },
      { name: 'Other Prospector', brand: { name: 'Other' } }
    ] as Ship[];
    expect(component.getCatalogShip('Prospector')).toBeNull();
  });
  it('translates presentation and preserves confirmed zero capacity without mutating the catalogue', () => {
    const raw = { name: 'C1 Spirit', focus: 'MEDIUM FREIGHT / GUN SHIP', size: 'Medium', scu: 0 } as Ship;
    component.catalogShips = [raw];
    expect(component.getCatalogShip('C1 Spirit')).toEqual({ ...raw, focus: 'Transport de fret moyen / Canonnière', size: 'Moyen', scu: 0 });
    expect(raw.scu).toBe(0);
    expect(raw.focus).toBe('MEDIUM FREIGHT / GUN SHIP');
  });
  it('preserves commas in quantities from the unstructured source', () => {
    expect(component.ingredients(offer)).toEqual(['2,500 × Ore', '4 × Token']);
  });
  it('preserves explicit ingredient quantities when preparing goals', () => {
    component.selectedGoalShip = offer;
    expect(component.getGoalPreviewIngredients()).toEqual([{ name: 'Ore', target: 2500 }, { name: 'Token', target: 4 }]);
  });
  it('preserves the SCU quantities supplied by vehicle contracts when preparing goals', () => {
    component.selectedGoalShip = {...offer, costText: '36 SCU Quantainium | 8 SCU Copper | 2 × Wikelo Favor'};
    expect(component.ingredientDetails(component.selectedGoalShip)[0]).toEqual({name: 'Quantainium', quantity: '36 SCU'});
    expect(component.getGoalPreviewIngredients()).toEqual([
      {name: 'Quantainium (SCU)', target: 36}, {name: 'Copper (SCU)', target: 8}, {name: 'Wikelo Favor', target: 2}
    ]);
  });
  it('never invents a quantity of one for a range or missing recipe quantity', async () => {
    component.canCreateGoals = true;
    component.selectedGoalShip = {...offer, costText: '2–4 × Ore | Unknown Token'};
    expect(component.getGoalPreviewIngredients()).toEqual([]);
    await component.confirmCreateGoal();
    expect(component.goalCreateStatus).toContain('objectif manuel');
    expect(component.isCreatingGoal).toBe(false);
  });
  it('uses only the supplied reward image when a vehicle is absent from the catalog', () => {
    expect(component.getShipImage('Pulse Wikelo Special', 'pulse', '/exact-pulse.webp')).toBe('/exact-pulse.webp');
    component.imageFailed('/exact-pulse.webp');
    expect(component.getShipImage('Pulse Wikelo Special', 'pulse', '/exact-pulse.webp')).toBeNull();
  });
  it('separates comma-delimited ingredients without splitting grouped numbers', () => {
    component.selectedGoalShip = { ...offer, costText: '1,250,000 x Ore, 2,500 × Token,4 x Part' };
    expect(component.ingredients(component.selectedGoalShip)).toEqual(['1,250,000 x Ore', '2,500 × Token', '4 x Part']);
    expect(component.getGoalPreviewIngredients()).toEqual([
      { name: 'Ore', target: 1250000 }, { name: 'Token', target: 2500 }, { name: 'Part', target: 4 }
    ]);
  });
  it('preserves commas in names and separates quantities after numbered names', () => {
    const source = { ...offer, costText: '2 × Module Mk2, 4 × Ore, refined | 5 × Token' };
    expect(component.ingredients(source)).toEqual(['2 × Module Mk2', '4 × Ore, refined', '5 × Token']);
  });
  it('keeps missing capacity distinct from zero and preserves the manufacturer logo', () => {
    const brand = { name: 'MISC', imageUrl: '/misc-logo.webp' };
    component.catalogShips = [{ name: 'Prospector', scu: null, brand } as Ship];
    expect(component.getCatalogShip('Prospector')?.scu).toBeNull();
    expect(component.getCatalogShip('Prospector')?.brand).toEqual(brand);
  });
  it('uses the visual placeholder after an image fails', () => {
    component.catalogShips = [{ name: 'Prospector', imageUrl: '/missing.png' } as Ship];
    component.imageFailed('/missing.png');
    expect(component.getShipImage('Prospector')).toBeNull();
  });
  it('distinguishes API failure from empty catalogue', () => {
    response = throwError(() => new Error('offline'));
    component.loadShips();
    expect(component.errorMessage).toContain('Impossible');
    expect(component.isLoading).toBe(false);
    response = of({ data: [] });
    component.loadShips();
    expect(component.errorMessage).toBe('');
    expect(component.ships).toEqual([]);
  });
  it('persists and clears the query in the shareable URL', async () => {
    component.setSearchTerm('Prospector');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(TestBed.inject(Router).url).toContain('q=Prospector');
    component.clearSearch();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(TestBed.inject(Router).url).not.toContain('q=');
  });
  it('separates ingredient quantities and component classifications for compact display', () => {
    const entry = {...offer, missionText: 'Mission: War Mod - Cost: 2x Ore', componentsText: 'Power Plant: 2x JS-500⭐ (Military A) | Shield: 3x FR-86⭐ (Military A)'};
    expect(component.ingredientDetails(entry)).toEqual([{name: 'Ore', quantity: '2,500 ×'}, {name: 'Token', quantity: '4 ×'}]);
    expect(component.equipmentDetails(entry)[0]).toEqual({name: 'JS-500', quantity: '2 ×', category: 'Centrale énergétique', grade: 'Militaire A'});
    expect(component.missionName(entry)).toBe('War Mod');
  });

  it('opens one sheet at a time, whatever the tab', () => {
    component.ships = [offer];
    component.toggleDetails(component.offerKey(offer));
    expect(component.openShip).toBe(offer);
    component.setView('weapons');
    expect(component.openShip).toBeNull();
    component.equipment = [{ id: 42, name: 'Zeta Weapon', family: 'FPS_WEAPON' }] as unknown as WikeloEquipment[];
    component.toggleEquipment(42);
    expect(component.openEquipment?.name).toBe('Zeta Weapon');
    component.toggleEquipment(42);
    expect(component.openEquipment).toBeNull();
    component.toggleEquipment(42);
    component.closeFiche();
    expect(component.openEquipment).toBeNull();
  });

  it('splits a Wikelo series from the model without changing any other name', () => {
    expect(wikeloSeries('Tiburon Wikelo War Special')).toEqual({ model: 'Tiburon', series: 'War Special' });
    expect(wikeloSeries('Nox Wikelo Special')).toEqual({ model: 'Nox', series: 'Special' });
    expect(wikeloSeries('ATLS Orange Line')).toEqual({ model: 'ATLS Orange Line', series: null });
  });

  it('falls back to the image of the base model, then to no image at all', () => {
    component.catalogShips = [
      { name: 'ATLS', imageUrl: '/atls.webp' }, { name: 'ATLS GEO', imageUrl: '/atls-geo.webp' },
      { name: 'Pulse', imageUrl: '/pulse.webp' }, { name: 'Pulse LX', imageUrl: '/pulse-lx.webp' },
      { name: 'Golem', externalId: 'golem', imageUrl: '/golem.webp' }
    ] as Ship[];
    const ship = (shipName: string, rewardUuid: string) => ({ ...offer, shipName, rewardUuid }) as WikeloShip;
    // La fiche du vaisseau lui-même passe avant tout.
    expect(component.shipVisual(ship('Golem Wikelo Work Special', 'golem'))).toEqual({ url: '/golem.webp', base: false });
    // Sans fiche : le modèle dont le nom entier se lit dans celui de l'offre, le plus long d'abord.
    expect(component.shipVisual(ship('ATLS Orange Line', 'paint'))).toEqual({ url: '/atls.webp', base: true });
    expect(component.shipVisual(ship('Argo ATLS GEO IKTI', 'geo'))).toEqual({ url: '/atls-geo.webp', base: true });
    const pulse = ship('Mirai Pulse Wikelo Special', 'pulse');
    expect(component.shipVisual(pulse)).toEqual({ url: '/pulse.webp', base: true });
    component.imageFailed('/pulse.webp');
    expect(component.shipVisual(pulse)).toEqual({ url: null, base: false });
    expect(component.shipVisual(ship('Unknown Hull', 'none'))).toEqual({ url: null, base: false });
  });

  it('shows a variant weapon or armor piece with its base model when it has no image of its own', () => {
    const recipe = (id: string, ingredients: Array<{ name: string; quantity: string; imageUrl?: string }>) =>
      ({ id, name: 'Trade', reputation: null, sourceUrl: '', sourceVersion: '5.0', ingredients, rewards: [] });
    const item = (id: number, name: string, family: string, imageUrl: string | null, recipes: unknown[] = []) =>
      ({ id, name, family, imageUrl, recipes }) as unknown as WikeloEquipment;
    const shadowflux = item(1, 'F55 "Shadowflux" LMG', 'FPS_WEAPON', null, [recipe('a', [{ name: 'Vanduul Metal', quantity: '5', imageUrl: '/metal.webp' }, { name: 'F55 LMG', quantity: '1', imageUrl: '/f55.webp' }])]);
    const markOne = item(2, 'F55 "Mark I" LMG', 'FPS_WEAPON', '/f55-mark.webp');
    const crimson = item(3, 'R97 "Crimson Camo" Shotgun', 'FPS_WEAPON', null, [recipe('b', [{ name: 'R97 Shotgun', quantity: '1' }])]);
    const legs = item(4, 'Corbel Legs Crush', 'ARMOR', null, [recipe('c', [{ name: 'Corbel Core Mire', quantity: '1', imageUrl: '/core.webp' }, { name: 'Corbel Legs Mire', quantity: '1', imageUrl: '/legs.webp' }])]);
    component.equipment = [shadowflux, markOne, crimson, legs];
    expect(component.equipmentVisual(markOne)).toEqual({ url: '/f55-mark.webp', base: false });
    // L'ingrédient du même modèle passe avant une autre variante.
    expect(component.equipmentVisual(shadowflux)).toEqual({ url: '/f55.webp', base: true });
    component.imageFailed('/f55.webp');
    expect(component.equipmentVisual(shadowflux)).toEqual({ url: '/f55-mark.webp', base: true });
    expect(component.equipmentVisual(crimson)).toEqual({ url: null, base: false });
    expect(component.equipmentVisual(legs)).toEqual({ url: '/legs.webp', base: true });
    expect(component.armorVisuals(component.filteredArmorSets[0])).toEqual([{ url: '/legs.webp', base: true }]);
    // Une pièce n'emprunte pas l'image d'une autre pièce de la même armure.
    const geistLegs = item(5, 'Geist Armor Legs Snow Camo', 'ARMOR', null);
    const geistHelmet = item(6, 'Geist Armor Helmet Snow Camo', 'ARMOR', '/geist-helmet.webp');
    const geistLegsBase = item(7, 'Geist Armor Legs ASD Edition', 'ARMOR', '/geist-legs.webp');
    component.equipment = [geistLegs, geistHelmet];
    expect(component.equipmentVisual(geistLegs)).toEqual({ url: null, base: false });
    component.equipment = [geistLegs, geistHelmet, geistLegsBase];
    expect(component.equipmentVisual(geistLegs)).toEqual({ url: '/geist-legs.webp', base: true });
  });

  it('illustrates an ingredient with the image the same object has in another exchange', () => {
    const illustrated = { ...offer, id: 2, ingredients: [{ name: 'Carinite (Pure)', quantity: '6', imageUrl: '/carinite.webp' }] } as unknown as WikeloShip;
    component.ships = [offer, illustrated];
    expect(component.chipImage({ name: 'carinite (pure)' })).toBe('/carinite.webp');
    expect(component.chipImage({ name: 'Wikelo Favor' })).toBeNull();
    expect(component.isFavor(' Wikelo Favor ')).toBe(true);
    component.imageFailed('/carinite.webp');
    expect(component.chipImage({ name: 'Carinite (Pure)', imageUrl: '/carinite.webp' })).toBeNull();
  });

  it('filters every tab by ingredient and announces the results on the tabs', () => {
    const recipe = (id: string, name: string) => ({ id, name: 'Trade', reputation: null, sourceUrl: '', sourceVersion: '5.0',
      ingredients: [{ name, quantity: '2' }], rewards: [] });
    const favor = { ...offer, id: 2, shipName: 'Golem', costText: null,
      ingredients: [{ name: 'Wikelo Favor', quantity: '8' }, { name: 'Quantainium', quantity: '36 SCU' }] } as unknown as WikeloShip;
    component.ships = [offer, favor];
    component.equipment = [
      { id: 1, name: 'Zeta Weapon', family: 'FPS_WEAPON', recipes: [recipe('a', 'Wikelo Favor')] },
      { id: 2, name: 'Alpha Weapon', family: 'FPS_WEAPON', recipes: [recipe('b', 'Carinite')] },
      { id: 3, name: 'Ana Helmet Endro', family: 'ARMOR', recipes: [recipe('c', 'Carinite')] }
    ] as unknown as WikeloEquipment[];
    component.isLoading = false;
    component.equipmentLoaded = true;
    expect(component.ingredientOptions).toEqual(['Carinite', 'Ore', 'Quantainium', 'Token', 'Wikelo Favor']);
    expect([component.tabCount('ships'), component.tabCount('weapons'), component.tabCount('armor')]).toEqual([2, 2, 1]);
    component.ingredientFilter = 'Wikelo Favor';
    expect(component.filteredShips).toEqual([favor]);
    expect([component.tabCount('ships'), component.tabCount('weapons'), component.tabCount('armor')]).toEqual([1, 1, 0]);
    expect(component.hasFilters).toBe(true);
    component.equipmentLoaded = false;
    expect(component.tabCount('weapons')).toBeNull();
  });

  it('lists the most requested ingredients of the open tab, counted in cards of that tab', () => {
    const recipe = (id: string, ...names: string[]) => ({ id, name: 'Trade', reputation: null, sourceUrl: '', sourceVersion: '5.0',
      ingredients: names.map(name => ({ name, quantity: '2', imageUrl: '/' + name + '.webp' })), rewards: [] });
    const ship = (id: number, ...names: string[]) => ({ ...offer, id, shipName: 'Ship ' + id, costText: null,
      ingredients: names.map(name => ({ name, quantity: '1' })) }) as unknown as WikeloShip;
    component.ships = [ship(1, 'Wikelo Favor', 'Ace Helmet'), ship(2, 'Wikelo Favor', 'Ace Helmet'), ship(3, 'Wikelo Favor', 'Polaris Bit')];
    component.equipment = [
      { id: 1, name: 'Zeta Weapon', family: 'FPS_WEAPON', recipes: [recipe('a', 'Jaclium', 'Wikelo Favor'), recipe('a2', 'Jaclium')] },
      { id: 2, name: 'Alpha Weapon', family: 'FPS_WEAPON', recipes: [recipe('b', 'Jaclium')] },
      { id: 3, name: 'Ana Helmet Endro', family: 'ARMOR', recipes: [recipe('c', 'Vanduul Metal')] },
      { id: 4, name: 'Ana Core Endro', family: 'ARMOR', recipes: [recipe('c', 'Vanduul Metal')] },
      { id: 5, name: 'Testudo Helmet Clanguard', family: 'ARMOR', recipes: [recipe('d', 'Vanduul Metal', 'Carinite')] }
    ] as unknown as WikeloEquipment[];
    // Un ingrédient demandé par une seule carte n'est pas proposé ; ceux des autres onglets non plus.
    expect(component.topIngredients.map(entry => [entry.name, entry.count])).toEqual([['Wikelo Favor', 3], ['Ace Helmet', 2]]);
    component.selectedView = 'weapons';
    // Deux échanges de la même arme comptent pour une carte.
    expect(component.topIngredients).toEqual([{ name: 'Jaclium', count: 2, imageUrl: '/Jaclium.webp' }]);
    component.selectedView = 'armor';
    // Deux pièces du même set comptent pour une carte.
    expect(component.topIngredients.map(entry => [entry.name, entry.count])).toEqual([['Vanduul Metal', 2]]);
    component.ingredientFilter = 'Vanduul Metal';
    component.equipmentLoaded = true;
    expect(component.tabCount('armor')).toBe(2);
    // Dix ex æquo pour huit places : aucun n'est retenu plutôt qu'un autre.
    const tied = Array.from({ length: 10 }, (_, index) => 'Item ' + index);
    component.ships = [ship(1, 'Wikelo Favor', ...tied), ship(2, 'Wikelo Favor', ...tied), ship(3, 'Wikelo Favor')];
    component.selectedView = 'ships';
    expect(component.topIngredients.map(entry => entry.name)).toEqual(['Wikelo Favor']);
  });

  it('shows the cost of an exchange on its card, structured or not, and folds a long list', () => {
    expect(component.shipChips(offer)).toEqual([{ name: 'Ore', quantity: '2,500 ×', imageUrl: null }, { name: 'Token', quantity: '4 ×', imageUrl: null }]);
    const detailed = { ...offer, ingredients: [{ name: 'Quantainium', quantity: '36 SCU' }, { name: 'Wikelo Favor', quantity: '0.5' }] } as unknown as WikeloShip;
    expect(component.shipChips(detailed)).toEqual([{ name: 'Quantainium', quantity: '36 SCU', imageUrl: null }, { name: 'Wikelo Favor', quantity: '0,5 ×', imageUrl: null }]);
    const long = Array.from({ length: 20 }, (_, index) => ({ name: 'Item ' + index, quantity: '1 ×' }));
    expect(component.shownChips(long).length).toBe(7);
    expect(component.hiddenChips(long)).toBe(13);
    expect(component.shownChips(long.slice(0, 8)).length).toBe(8);
    expect(component.hiddenChips(long.slice(0, 8))).toBe(0);
    expect(component.quantity('several')).toBe('several');
    expect(component.quantity(' ')).toBeNull();
  });

  it('sorts by the reputation an exchange gives, without changing the published order by name', () => {
    const low = { ...offer, id: 2, shipName: 'Alpha', reputationGain: 20 } as WikeloShip;
    const high = { ...offer, id: 3, shipName: 'Zulu', reputationGain: 500 } as WikeloShip;
    component.ships = [low, offer, high];
    expect(component.filteredShips).toEqual([low, offer, high]);
    component.sort = 'reputation';
    expect(component.filteredShips).toEqual([high, low, offer]);
    expect(component.ships).toEqual([low, offer, high]);
  });

  it('reorders armor sets by reputation even when their pieces keep the same order', () => {
    const recipe = (id: string, reputationGain: number) => ({ id, name: 'Trade', reputation: null, reputationGain, sourceUrl: '', sourceVersion: '5.0', ingredients: [], rewards: [] });
    component.equipment = [
      { id: 1, name: 'Ana Helmet Z', family: 'ARMOR', recipes: [recipe('z', 100)] },
      { id: 2, name: 'Ana Legs A', family: 'ARMOR', recipes: [recipe('a', 50)] }
    ] as unknown as WikeloEquipment[];
    expect(component.filteredArmorSets.map(set => set.name)).toEqual(['Ana A', 'Ana Z']);
    component.sort = 'reputation';
    expect(component.filteredArmorSets.map(set => set.name)).toEqual(['Ana Z', 'Ana A']);
    component.sort = 'name';
    expect(component.filteredArmorSets.map(set => set.name)).toEqual(['Ana A', 'Ana Z']);
  });

  it('describes a card with what the catalogue knows and never shows an unknown manufacturer', () => {
    expect(component.shipSubtitle({ ...offer, rewardManufacturer: 'MISC' } as WikeloShip, null)).toBe('MISC');
    expect(component.shipSubtitle(offer, { brand: { name: 'MISC' }, focus: 'Minage', size: 'Petit' } as Ship)).toBe('MISC · Minage · Petit');
    const weapon = { family: 'FPS_WEAPON', manufacturer: 'Unknown', description: "Type d'article : Lanceur\nFabricant : Inconnu" } as WikeloEquipment;
    expect(component.equipmentSubtitle(weapon)).toBe('Lanceur');
    expect(component.equipmentSubtitle({ family: 'FPS_WEAPON', manufacturer: 'Gemini', description: null } as WikeloEquipment)).toBe('Arme · Gemini');
  });

  it('limits Wikelo objective controls to administrators', () => {
    profileRoles = ['OFFICIER'];
    component.ngOnInit();
    expect(component.canCreateGoals).toBe(false);
    component.openGoalModal(offer);
    expect(component.isGoalModalOpen).toBe(false);
    profileRoles = ['ADMIN'];
    component.ngOnInit();
    expect(component.canCreateGoals).toBe(true);
    component.openGoalModal(offer);
    expect(component.isGoalModalOpen).toBe(true);
  });

  it('keeps equipment browsing separate and persists the view in the shared URL', async () => {
    component.setView('equipment');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(TestBed.inject(Router).url).toContain('view=weapons');
    expect(component.selectedView).toBe('weapons');
    expect(component.equipmentLoaded).toBe(true);
    expect(component.equipment).toEqual([]);
    expect(component.ships).toEqual([offer]);
  });

  it('closes expanded equipment with Escape without closing an active goal dialog', () => {
    component.expandedEquipmentId = 42;
    component.closeDetailsOnEscape();
    expect(component.expandedEquipmentId).toBeNull();
    component.expandedShipName = 'Prospector';
    component.isGoalModalOpen = true;
    component.closeDetailsOnEscape();
    expect(component.expandedShipName).toBe('Prospector');
  });

  it('keeps weapons and armor separate while searching recipe ingredients', () => {
    const armor = {id: 1, name: 'Ana Arms Endro', family: 'ARMOR', description: null,
      recipes: [{id: 'ana', name: 'Ana armor', reputation: 'None', sourceUrl: '', sourceVersion: null,
        ingredients: [{name: 'Carinite', quantity: '3 SCU'}], rewards: [{name: 'Ana Arms Endro', quantity: '1'}]}]} as WikeloEquipment;
    const weapon = {id: 2, name: 'Scourge', family: 'FPS_WEAPON'} as WikeloEquipment;
    component.equipment = [armor, weapon];
    component.selectedView = 'armor';
    component.searchTerm = 'Carinite';
    expect(component.filteredEquipment).toEqual([armor]);
    component.selectedView = 'weapons';
    expect(component.filteredEquipment).toEqual([]);
    component.searchTerm = '';
    expect(component.filteredEquipment).toEqual([weapon]);
  });

  it('places equipment with a current recipe before unavailable entries', () => {
    const available = {id: 3, name: 'Zeta Weapon', family: 'FPS_WEAPON', recipes: [{id: 'zeta', name: 'Zeta trade',
      reputation: null, sourceUrl: '', sourceVersion: '4.10', ingredients: [], rewards: []}]} as unknown as WikeloEquipment;
    const unavailable = {id: 4, name: 'Alpha Weapon', family: 'FPS_WEAPON'} as WikeloEquipment;
    component.equipment = [unavailable, available];
    component.selectedView = 'weapons';
    expect(component.filteredEquipment).toEqual([available, unavailable]);
  });

  it('shows the source size, or the size class when the label is missing, and nothing invented otherwise', () => {
    expect(shipSizeLabel('Medium', 5)).toBe('Moyen');
    expect(shipSizeLabel(null, 2)).toBe('Petit');
    expect(shipSizeLabel(undefined, 3)).toBe('Moyen');
    expect(shipSizeLabel('', 5)).toBe('Grand');
    expect(shipSizeLabel('undefined', 6)).toBe('Capital');
    expect(shipSizeLabel(null, null)).toBeUndefined();
    const wikeloVariant = { name: 'Nox Wikelo Special', size: undefined, sizeClass: 1, externalId: 'nox' } as unknown as Ship;
    component.catalogShips = [wikeloVariant];
    expect(component.getCatalogShip('Nox Wikelo Special', 'nox')?.size).toBe('Petit');
  });

  it('groups armor pieces by model and variant, in piece order, and keeps the set available when one piece is', () => {
    const recipe = { id: 'testudo', name: 'Testudo trade', reputation: null, sourceUrl: '', sourceVersion: '4.10', ingredients: [], rewards: [] };
    const piece = (id: number, name: string, recipes: unknown[] = []) => ({ id, name, family: 'ARMOR', manufacturer: 'Clark Defense Systems', recipes } as unknown as WikeloEquipment);
    const sets = groupArmorSets([
      piece(1, 'Testudo Legs Clanguard', [recipe]), piece(2, 'Testudo Helmet Clanguard', [recipe]), piece(3, 'Testudo Backpack Clanguard'),
      piece(4, 'Geist Armor Core Snow Camo'), piece(5, 'Geist Backpack Snow Camo'),
      piece(6, 'BUL-H4 Armor Snow Camo'), piece(7, 'BUL-H4 Helmet Snow Camo'),
      piece(8, 'H4-PBF Ammo Carrier Snow Camo'), piece(9, 'Bokto Helmet')
    ]);
    expect(sets.map(set => set.name)).toEqual(['Bokto', 'BUL-H4 Snow Camo', 'Geist Snow Camo', 'H4-PBF Ammo Carrier Snow Camo', 'Testudo Clanguard']);
    const testudo = sets.find(set => set.name === 'Testudo Clanguard')!;
    expect(testudo.pieces.map(entry => entry.label)).toEqual(['Casque', 'Jambes', 'Sac à dos']);
    expect(testudo.available).toBe(true);
    expect(testudo.pieces.find(entry => entry.label === 'Sac à dos')!.available).toBe(false);
    // Le même échange récompense deux pièces : il n'apparaît qu'une fois pour le set.
    expect(testudo.recipes.map(entry => entry.id)).toEqual(['testudo']);
    expect(sets.find(set => set.name === 'BUL-H4 Snow Camo')!.pieces.map(entry => entry.label)).toEqual(['Casque', 'Torse']);
    expect(sets.find(set => set.name === 'Geist Snow Camo')!.available).toBe(false);
  });

  it('splits weapons and armor sets between available and unavailable exchanges', () => {
    const recipe = { id: 'r', name: 'Trade', reputation: null, sourceUrl: '', sourceVersion: '4.10', ingredients: [], rewards: [] };
    component.equipment = [
      {id: 1, name: 'Zeta Weapon', family: 'FPS_WEAPON', recipes: [recipe]}, {id: 2, name: 'Alpha Weapon', family: 'FPS_WEAPON'},
      {id: 3, name: 'Ana Helmet Endro', family: 'ARMOR', recipes: [recipe]}, {id: 4, name: 'Corbel Core Crush', family: 'ARMOR'}
    ] as unknown as WikeloEquipment[];
    component.selectedView = 'weapons';
    expect(component.availableEquipment.map(item => item.name)).toEqual(['Zeta Weapon']);
    expect(component.unavailableEquipment.map(item => item.name)).toEqual(['Alpha Weapon']);
    component.selectedView = 'armor';
    expect(component.availableArmorSets.map(set => set.name)).toEqual(['Ana Endro']);
    expect(component.unavailableArmorSets.map(set => set.name)).toEqual(['Corbel Crush']);
    component.searchTerm = 'corbel';
    expect(component.availableArmorSets).toEqual([]);
    expect(component.unavailableArmorSets.map(set => set.name)).toEqual(['Corbel Crush']);
  });

  it('extracts armor specifications without changing units or discarding descriptive prose', () => {
    const armor = {id: 1, family: 'ARMOR', manufacturer: null,
      description: "Type d'article : Armure Lourde\nRéduction des dégâts : 40%\nTempérature de fonctionnement : -95 / 120 °C\nProtection contre les radiations : 52800 REM\nNeutralisation des radiations : 251,1 REM/s\n\nCette armure comporte des crocs.\nDes os sont fixés à l’ensemble.\n\nCouleur : sombre."
    } as WikeloEquipment;
    const presentation = component.equipmentPresentation(armor);
    expect(presentation.characteristics.map(field => field.value)).toEqual(['Armure Lourde', '40%', '-95 / 120 °C', '52800 REM', '251,1 REM/s']);
    expect(presentation.paragraphs).toEqual(['Cette armure comporte des crocs. Des os sont fixés à l’ensemble.', 'Couleur : sombre.']);
  });

  it('does not repeat a known manufacturer and retains one found only in the description', () => {
    const weapon = {description: 'Fabricant : Behring\nCapacité  du chargeur : 6\nPortée effective : 80 m', manufacturer: 'Behring'} as WikeloEquipment;
    expect(component.equipmentPresentation(weapon).characteristics.map(field => field.label)).toEqual(['Chargeur', 'Portée effective']);
    weapon.manufacturer = null;
    expect(component.equipmentPresentation(weapon).characteristics[0]).toEqual({label: 'Fabricant', value: 'Behring', tone: 'general'});
  });

  it('translates a None reputation without inventing an absent requirement', () => {
    expect(component.equipmentReputation('None')).toBe('Aucune');
    expect(component.equipmentReputation(null)).toBeNull();
    expect(component.equipmentReputation(' 900 ')).toBe('900');
  });

});
