-- Ticket 235 : la direction de thèse peut fermer les demandes de mise en relation
-- sur chacun de ses sujets / offres d'encadrement, indépendamment du champ
-- "active" (piloté par ADUM/Amethis). Les lignes existantes restent NULL :
-- NULL = demandes autorisées, seul FALSE ferme les demandes.
ALTER TABLE proposition_these
    ADD COLUMN IF NOT EXISTS accepte_demandes_mise_en_relation BOOLEAN DEFAULT TRUE;
