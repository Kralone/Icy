-- Fits de minage enregistrés par un membre pour le calculateur de fracture (Ressources minage).
-- fit : vaisseaux, têtes, modules et gadget, désignés par leur identifiant du catalogue.
-- Un membre ne peut pas avoir deux fits du même nom, sans tenir compte de la casse.
CREATE TABLE core.mining_fits (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
    name       VARCHAR(60) NOT NULL,
    fit        JSONB       NOT NULL,
    created_at TIMESTAMP   NOT NULL,
    updated_at TIMESTAMP   NOT NULL,
    CONSTRAINT ck_mining_fits_name CHECK (btrim(name) <> '')
);

CREATE UNIQUE INDEX uk_mining_fits_user_name ON core.mining_fits (user_id, LOWER(name));
