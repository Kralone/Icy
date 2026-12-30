import { Guide } from '../../../model/guide.model';
import { emptyGuideDocument, mergePublishedGuide } from './guide-published.utils';
import { GuideDocument } from './guide-template/guide-template.types';

function remoteGuide(content: string, overrides: Partial<Guide> = {}): Guide {
  return {
    id: 7,
    slug: 'storm-breaker',
    title: 'Guide Storm Breaker',
    summary: 'Résumé en base',
    content,
    status: 'LIVE',
    published: true,
    gameVersion: 'Alpha 4.9',
    updatedAt: '2026-12-30T08:00:00',
    createdAt: '2026-12-30T08:00:00',
    ...overrides
  };
}

const builtIn: GuideDocument = {
  ...emptyGuideDocument('minage'),
  title: 'Guide du code',
  subtitle: 'Sous-titre du code',
  readTime: '15 min',
  sections: [{ id: 'fondations', title: 'Fondations' }]
};

describe('mergePublishedGuide', () => {
  it('keeps the built-in sections when the stored content has none', () => {
    const merged = mergePublishedGuide(builtIn, remoteGuide('{"sections": []}'));

    expect(merged.sections).toEqual(builtIn.sections);
    expect(merged.title).toBe('Guide Storm Breaker');
    expect(merged.status).toEqual({ label: 'Disponible', tone: 'live' });
  });

  it('replaces the built-in sections with the stored ones', () => {
    const merged = mergePublishedGuide(builtIn, remoteGuide('{"sections": [{"id": "scan", "title": "Scan"}]}'));

    expect(merged.sections).toEqual([{ id: 'scan', title: 'Scan' }]);
    expect(merged.readTime).toBe('15 min');
  });

  it('builds a guide stored only in the database', () => {
    const content = JSON.stringify({
      readTime: '10 min',
      difficulty: 'Débutant',
      tags: ['storm breaker'],
      glossary: [{ term: 'OLP', definition: 'Orbital Laser Platform' }],
      sections: [{ id: 'acces', title: 'Accès' }]
    });

    const merged = mergePublishedGuide(emptyGuideDocument('storm-breaker'), remoteGuide(content));

    expect(merged).toEqual(expect.objectContaining({
      slug: 'storm-breaker',
      title: 'Guide Storm Breaker',
      subtitle: 'Résumé en base',
      gameVersion: 'Alpha 4.9',
      readTime: '10 min',
      difficulty: 'Débutant',
      tags: ['storm breaker'],
      showTopbarTabs: false
    }));
    expect(merged.glossary).toEqual([{ term: 'OLP', definition: 'Orbital Laser Platform' }]);
    expect(merged.sections).toEqual([{ id: 'acces', title: 'Accès' }]);
  });

  it('keeps the base document when the stored content is not valid JSON', () => {
    expect(mergePublishedGuide(builtIn, remoteGuide('{sections'))).toBe(builtIn);
  });
});
