-- Ticket 196 : figer les documents joints sur chaque demande de mise en relation.
-- Les demandes existantes gardent cv_key / piece_keys vides : le téléchargement
-- retombe alors sur les documents du profil (comportement antérieur).

ALTER TABLE demande_mise_en_relation ADD COLUMN IF NOT EXISTS cv_key VARCHAR(512);

CREATE TABLE IF NOT EXISTS demande_piece_key (
    demande_id BIGINT NOT NULL,
    piece_key VARCHAR(512) NOT NULL,
    CONSTRAINT pk_demande_piece_key PRIMARY KEY (demande_id, piece_key)
);

ALTER TABLE demande_piece_key
    ADD CONSTRAINT fk_demande_piece_key_demande
    FOREIGN KEY (demande_id) REFERENCES demande_mise_en_relation(id);
