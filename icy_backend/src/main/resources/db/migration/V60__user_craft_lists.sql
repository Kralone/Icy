-- Outil de craft : liste de fabrication d'un membre, enregistrée sur son compte (une ligne par membre).
-- entries : [{"id": plan, "count": quantité}] dans l'ordre d'ajout ; choices : pièces retenues d'un plan à pièces au choix ;
-- gathered : matériau déjà réuni et quantité couverte au moment où il a été coché.
-- version avance à chaque écriture : 0 tant que le membre n'a rien enregistré.
CREATE TABLE core.user_craft_lists (
    user_id UUID NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
    entries JSONB NOT NULL DEFAULT '[]'::jsonb,
    choices JSONB NOT NULL DEFAULT '{}'::jsonb,
    gathered JSONB NOT NULL DEFAULT '{}'::jsonb,
    version BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_user_craft_lists PRIMARY KEY (user_id),
    CONSTRAINT ck_user_craft_lists_entries CHECK (jsonb_typeof(entries) = 'array'),
    CONSTRAINT ck_user_craft_lists_choices CHECK (jsonb_typeof(choices) = 'object'),
    CONSTRAINT ck_user_craft_lists_gathered CHECK (jsonb_typeof(gathered) = 'object'),
    CONSTRAINT ck_user_craft_lists_version CHECK (version >= 0)
);
