-- Paiement en ligne des offres (7.3), par Dexpay.
CREATE TABLE paiements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  offre_id uuid NOT NULL REFERENCES offres(id),
  utilisateur_id uuid NOT NULL REFERENCES utilisateurs(id),
  montant_fcfa integer NOT NULL CHECK (montant_fcfa > 0),
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','paye','echoue','annule','expire')),
  sandbox boolean NOT NULL,
  url text NOT NULL,
  anomalie text,
  expire_le timestamptz NOT NULL,
  paye_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now()
);
-- Un seul lien ouvert par fiche et par offre.
CREATE UNIQUE INDEX ON paiements (fiche_id, offre_id) WHERE statut = 'en_attente';
CREATE INDEX ON paiements (statut, expire_le);
