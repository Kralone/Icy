export interface Guide {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  content: string;
  status: string;
  published: boolean;
  gameVersion: string | null;
  updatedAt: string;
  createdAt: string;
}

/** Forme d'un slug de guide : il sert d'adresse `/guides/<slug>`. Le backend applique la même règle. */
export const GUIDE_SLUG_PATTERN = '[a-z0-9]+(?:-[a-z0-9]+)*';
