-- Banque : toute sortie d'argent (dépense, reversement, ajustement à la baisse) est d'abord une demande.
-- Elle ne compte dans le solde qu'une fois approuvée par un officier ou un administrateur autre que son déclarant.
-- Les mouvements déjà saisis restent valables : ils passent en CONFIRMED sans décideur.
ALTER TABLE bank.entries
    ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'CONFIRMED',
    ADD COLUMN decided_by UUID REFERENCES core.users(id),
    ADD COLUMN decided_at TIMESTAMP,
    ADD COLUMN decision_note VARCHAR(300);

ALTER TABLE bank.entries
    ADD CONSTRAINT ck_bank_entries_status CHECK (status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'WITHDRAWN')),
    -- Une décision a toujours son auteur et son heure ; une demande en attente n'en a pas.
    ADD CONSTRAINT ck_bank_entries_decision CHECK ((decided_by IS NULL) = (decided_at IS NULL)
        AND (status <> 'PENDING' OR decided_by IS NULL)
        AND (status NOT IN ('REJECTED', 'WITHDRAWN') OR decided_by IS NOT NULL)),
    -- Personne n'approuve ni ne refuse sa propre demande, ni l'argent qui lui est destiné
    -- (le retrait par le déclarant est le seul cas où il décide lui-même).
    ADD CONSTRAINT ck_bank_entries_no_self_approval CHECK (status = 'WITHDRAWN' OR decided_by IS NULL
        OR (decided_by <> recorded_by AND decided_by IS DISTINCT FROM user_id)),
    -- On n'annule qu'un mouvement confirmé : une demande se refuse ou se retire.
    ADD CONSTRAINT ck_bank_entries_cancel_confirmed CHECK (cancelled_at IS NULL OR status = 'CONFIRMED');

CREATE INDEX idx_bank_entries_pending ON bank.entries(recorded_at) WHERE status = 'PENDING';
