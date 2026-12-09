-- Ticket 108 : les domaines scientifiques du profil directeur de thèse
-- passent d'un champ unique à une multi-sélection.

CREATE TABLE IF NOT EXISTS profil_dt_domaines_scientifiques (
    profil_id VARCHAR(36) NOT NULL,
    domaine VARCHAR(255) NOT NULL,
    CONSTRAINT pk_profil_dt_domaines_scientifiques PRIMARY KEY (profil_id, domaine),
    CONSTRAINT fk_profil_dt_domaines_scientifiques FOREIGN KEY (profil_id)
        REFERENCES profil_directeur_these(id)
);

-- Reprise des valeurs existantes. L'ancienne colonne est conservée (non destructive).
INSERT INTO profil_dt_domaines_scientifiques (profil_id, domaine)
SELECT id, BTRIM(domaine_scientifique)
FROM profil_directeur_these
WHERE domaine_scientifique IS NOT NULL AND BTRIM(domaine_scientifique) <> '';
