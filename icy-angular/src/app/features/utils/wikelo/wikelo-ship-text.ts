/** Lecture des textes publiés d'une offre Wikelo (coût, équipement), quand le détail structuré manque. */

export interface WikeloTextItem { name: string; quantity: string | null; }
export interface WikeloTextEquipment extends WikeloTextItem { category: string; grade: string | null; }

const TEXT_CATEGORIES: Record<string, string> = {
  component: 'Composant', 'power plant': 'Centrale énergétique', shield: 'Bouclier', 'quantum drive': 'Moteur quantique',
  cooler: 'Refroidisseur', weapon: 'Arme', weapons: 'Armes', missile: 'Missile', missiles: 'Missiles',
  'missile rack': 'Support de missiles', turret: 'Tourelle', 'mining laser': 'Laser de minage'
};

export function toParts(value: string | null | undefined): string[] {
  return (value ?? '').split('|').map(part => part.trim()).filter(part => part.length > 0);
}

/** Les virgules peuvent appartenir à une quantité ou à un nom : le texte source n'est coupé qu'entre deux ingrédients. */
export function splitIngredients(costText: string | null | undefined): string[] {
  return (costText ?? '').split(/(?:[|\n]+|(?<!\d),(?=\s*\d[\d,]*\s*[xX×])|,(?=\s+\d[\d,]*\s*[xX×]))/)
    .map(part => part.trim()).filter(Boolean);
}

export function itemDetails(value: string): WikeloTextItem {
  value = value.replace(/[⭐★☆🌟]\uFE0F?/gu, '').trim();
  const match = value.match(/^(\d[\d,.]*)\s*(?:[xX×]\s*|\s+(SCU)\s+)(.+)$/i);
  return match ? { name: match[3].trim(), quantity: match[1] + (match[2] ? ' SCU' : ' ×') }
    : { name: value, quantity: null };
}

/** Quantité de la source telle qu'elle s'affiche : « 36 SCU », « 50 × ». Une quantité qui n'est pas un nombre reste telle quelle. */
export function quantityLabel(quantity: string | null | undefined): string | null {
  const value = (quantity ?? '').trim();
  if (!value) return null;
  const scu = value.match(/^(.*\d)\s*SCU$/i);
  if (scu) return scu[1].replace(/\./g, ',') + ' SCU';
  return /^\d[\d.,]*$/.test(value) ? value.replace(/\./g, ',') + ' ×' : value;
}

export function textEquipment(componentsText: string | null | undefined): WikeloTextEquipment[] {
  return toParts(componentsText).map(value => {
    const separator = value.indexOf(':');
    const rawCategory = separator > 0 ? value.slice(0, separator).trim() : '';
    const item = itemDetails(separator > 0 ? value.slice(separator + 1).trim() : value);
    const grade = item.name.match(/\s*\(([^()]*)\)\s*$/);
    return { ...item, category: TEXT_CATEGORIES[rawCategory.toLowerCase()] ?? rawCategory,
      name: grade ? item.name.slice(0, grade.index).trim() : item.name,
      grade: grade ? grade[1].replace(/Military/gi, 'Militaire').replace(/Industrial/gi, 'Industriel').replace(/Civilian/gi, 'Civil') : null };
  });
}
