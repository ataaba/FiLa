ALTER TABLE utilisateurs
  ADD permissions_retirees text[] NOT NULL DEFAULT '{}',
  ADD cgu_version text,
  ADD cgu_acceptees_le timestamptz;
ALTER TABLE demandes ADD montant_fcfa integer CHECK (montant_fcfa >= 0);
ALTER TABLE transferts
  ADD reference text,
  ADD numero_suivi text,
  ADD etat_le timestamptz;
CREATE UNIQUE INDEX ON transferts (reference);
