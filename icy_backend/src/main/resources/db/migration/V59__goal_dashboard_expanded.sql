-- Objectif épinglé : détails dépliés ou repliés par défaut sur le tableau de bord.
-- Repliés par défaut, comme avant cette migration.
ALTER TABLE goals.goals
    ADD COLUMN dashboard_expanded BOOLEAN NOT NULL DEFAULT FALSE;
