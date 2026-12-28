/**
 * Visuels fournis avec le site pour les objets Wikelo que le catalogue laisse sans image.
 * L'image du catalogue passe toujours avant : ces visuels ne servent que de repli.
 */
const BUNDLED: ReadonlyArray<{ uuid: string; name: string; file: string }> = [
  { uuid: '905ba346-0202-4ee4-853e-cfdb2350b195', name: 'Metamaterial Test #146', file: 'metamaterial-test-146.webp' },
  { uuid: '8fbead8a-4e5b-4d63-bb80-442151e29094', name: 'Metamaterial Test #152', file: 'metamaterial-test-152.webp' },
  { uuid: '201c173f-902d-48f7-8312-c48d513a1fed', name: 'Metamaterial Test #173', file: 'metamaterial-test-173.webp' },
  { uuid: '6a0f515c-5c09-43a0-b8c7-27fab55301d9', name: 'Metamaterial Test #188', file: 'metamaterial-test-188.webp' },
];

/** Par identifiant de l'objet, sinon par nom exact pour une offre publiée avant l'ajout des identifiants. */
export function bundledWikeloImage(uuid: string | null | undefined, name: string | null | undefined): string | null {
  const found = BUNDLED.find(entry => entry.uuid === uuid) ?? BUNDLED.find(entry => entry.name === name?.trim());
  return found ? `/assets/images/wikelo/${found.file}` : null;
}
