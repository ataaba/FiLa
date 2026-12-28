CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  type text NOT NULL CHECK (type IN ('pays','region','departement','commune','quartier','village')),
  parent_id uuid REFERENCES zones(id),
  variantes text[] NOT NULL DEFAULT '{}',
  repere text
);
CREATE INDEX ON zones (parent_id);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  parent_id uuid REFERENCES categories(id),
  actif boolean NOT NULL DEFAULT true,
  ordre integer NOT NULL DEFAULT 0
);
CREATE INDEX ON categories (parent_id);

CREATE TABLE utilisateurs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  contact text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('prestataire','agent','admin')),
  statut text NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif','suspendu')),
  cree_le timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE utilisateur_zones (
  utilisateur_id uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  zone_id uuid NOT NULL REFERENCES zones(id),
  PRIMARY KEY (utilisateur_id, zone_id)
);

CREATE TABLE codes_confirmation (
  contact text PRIMARY KEY,
  code_hash text NOT NULL,
  expire_le timestamptz NOT NULL,
  essais integer NOT NULL DEFAULT 0,
  envoye_le timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  jeton_hash text PRIMARY KEY,
  utilisateur_id uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  expire_le timestamptz NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sessions (utilisateur_id);

CREATE TABLE fiches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  description text NOT NULL DEFAULT '',
  statut text NOT NULL CHECK (statut IN ('brouillon','soumise','a_corriger','publiee','suspendue','archivee')),
  responsable_id uuid REFERENCES utilisateurs(id),
  creee_par_agent_id uuid REFERENCES utilisateurs(id),
  zone_id uuid NOT NULL REFERENCES zones(id),
  repere text NOT NULL,
  gps geography(Point, 4326),
  horaires jsonb NOT NULL DEFAULT '[]',
  verifiee boolean NOT NULL DEFAULT false,
  date_confirmation timestamptz,
  motif_decision text,
  maj_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON fiches (statut, zone_id);
CREATE INDEX ON fiches (responsable_id);
CREATE INDEX ON fiches (creee_par_agent_id);
CREATE INDEX ON fiches USING gist (gps);

CREATE TABLE fiche_categories (
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  categorie_id uuid NOT NULL REFERENCES categories(id),
  ordre integer NOT NULL DEFAULT 0,
  PRIMARY KEY (fiche_id, categorie_id)
);
CREATE INDEX ON fiche_categories (categorie_id);

CREATE TABLE contacts (
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('telephone','whatsapp','courriel','web')),
  valeur text NOT NULL,
  -- chiffres seuls pour les numéros : détection des doublons
  normalise text NOT NULL,
  public boolean NOT NULL DEFAULT true,
  ordre integer NOT NULL DEFAULT 0,
  PRIMARY KEY (fiche_id, type, valeur)
);
CREATE INDEX ON contacts (normalise);

CREATE TABLE collectes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES utilisateurs(id),
  -- identifiant généré sur l'appareil : un nouvel envoi ne crée pas de doublon
  cle_client text NOT NULL,
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  consentement_le date NOT NULL,
  recue_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, cle_client)
);

CREATE TABLE decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  admin_id uuid NOT NULL REFERENCES utilisateurs(id),
  decision text NOT NULL CHECK (decision IN ('publier','corriger','refuser','suspendre')),
  motif text,
  date timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON decisions (fiche_id);

CREATE TABLE revendications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  demandeur_id uuid NOT NULL REFERENCES utilisateurs(id),
  message text NOT NULL,
  statut text NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte','acceptee','refusee')),
  motif text,
  date timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON revendications (fiche_id, demandeur_id) WHERE statut = 'ouverte';

CREATE TABLE signalements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  auteur_id uuid REFERENCES utilisateurs(id),
  motif text NOT NULL,
  statut text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert','traite')),
  date timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE journal (
  id bigserial PRIMARY KEY,
  acteur_id uuid REFERENCES utilisateurs(id),
  action text NOT NULL,
  ressource text NOT NULL,
  date timestamptz NOT NULL DEFAULT now()
);
