CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Profils (cahier des charges, 4)
ALTER TABLE utilisateurs DROP CONSTRAINT utilisateurs_role_check;
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check CHECK (role IN
  ('utilisateur','prestataire','livreur','agent','superviseur','commercial','moderateur','admin','super_admin'));
ALTER TABLE utilisateurs
  ADD contact_secours text UNIQUE,
  ADD totp_secret text,
  ADD totp_actif boolean NOT NULL DEFAULT false,
  ADD totp_dernier bigint,
  ADD preferences jsonb NOT NULL DEFAULT '{"courriel":true,"sms":true,"promotions":false}',
  ADD supprime_le timestamptz;
ALTER TABLE sessions ADD renforcee boolean NOT NULL DEFAULT false;

-- Compte professionnel distinct d'une fiche
CREATE TABLE organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE membres (
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  utilisateur_id uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  droit text NOT NULL CHECK (droit IN ('proprietaire','gestionnaire','collaborateur')),
  PRIMARY KEY (organisation_id, utilisateur_id)
);

-- Contenu complet d'une fiche (5.2)
ALTER TABLE fiches
  ADD organisation_id uuid REFERENCES organisations(id),
  ADD type text NOT NULL DEFAULT 'etablissement' CHECK (type IN ('etablissement','independant')),
  ADD adresse text,
  ADD adresse_privee boolean NOT NULL DEFAULT false,
  ADD reseaux jsonb NOT NULL DEFAULT '[]',
  ADD equipements text[] NOT NULL DEFAULT '{}',
  ADD specialites text[] NOT NULL DEFAULT '{}',
  ADD intervention_domicile boolean NOT NULL DEFAULT false,
  ADD modalites_rdv text,
  ADD disponibilite text NOT NULL DEFAULT 'non_renseigne' CHECK (disponibilite IN ('disponible','occupe','indisponible','non_renseigne')),
  ADD disponibilite_maj timestamptz,
  ADD fermeture text NOT NULL DEFAULT 'aucune' CHECK (fermeture IN ('aucune','temporaire','definitive')),
  ADD gps_precision_m real,
  ADD source text,
  ADD version integer NOT NULL DEFAULT 1,
  ADD fusionnee_dans uuid REFERENCES fiches(id),
  ADD relance_le timestamptz,
  ADD texte_recherche text NOT NULL DEFAULT '',
  -- Calculés par l'application (indexer) pour ne pas les recalculer à chaque recherche.
  ADD nom_recherche text NOT NULL DEFAULT '',
  ADD qualite smallint NOT NULL DEFAULT 0;
CREATE INDEX ON fiches (verifiee DESC, qualite DESC, nom, id) WHERE statut = 'publiee';
CREATE INDEX ON fiches USING gin (texte_recherche gin_trgm_ops);
CREATE INDEX ON fiches (organisation_id);

CREATE TABLE fiche_zones (
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  zone_id uuid NOT NULL REFERENCES zones(id),
  PRIMARY KEY (fiche_id, zone_id)
);

ALTER TABLE zones ADD lat double precision CHECK (lat BETWEEN -90 AND 90), ADD lng double precision CHECK (lng BETWEEN -180 AND 180);

-- Champs de devis adaptés à la catégorie (7.2)
ALTER TABLE categories ADD champs_devis jsonb NOT NULL DEFAULT '[]', ADD fusionnee_dans uuid REFERENCES categories(id);

CREATE TABLE contenus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('service','produit','realisation','actualite','promotion')),
  titre text NOT NULL,
  description text NOT NULL DEFAULT '',
  prix_fcfa integer,
  debut date,
  fin date,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','publie','refuse')),
  motif text,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON contenus (fiche_id, statut);

-- Demandes : devis, rendez-vous, livraison (6.2, 7.2)
CREATE TABLE demandes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('devis','rendez_vous','livraison')),
  demandeur_id uuid NOT NULL REFERENCES utilisateurs(id),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  statut text NOT NULL DEFAULT 'envoyee' CHECK (statut IN
    ('envoyee','consultee','proposition','acceptee','refusee','annulee','cloturee')),
  contenu jsonb NOT NULL,
  debut timestamptz,
  fin timestamptz,
  cle_client text,
  cree_le timestamptz NOT NULL DEFAULT now(),
  maj_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (demandeur_id, cle_client),
  -- Aucune double réservation d'un créneau confirmé.
  CONSTRAINT pas_de_double_reservation EXCLUDE USING gist
    (fiche_id WITH =, tstzrange(debut, fin) WITH &&) WHERE (type = 'rendez_vous' AND statut = 'acceptee')
);
CREATE INDEX ON demandes (fiche_id, cree_le);
CREATE TABLE demande_evenements (
  id bigserial PRIMARY KEY,
  demande_id uuid NOT NULL REFERENCES demandes(id) ON DELETE CASCADE,
  acteur_id uuid REFERENCES utilisateurs(id),
  statut text NOT NULL,
  message text,
  date timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE regles_rdv (
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  jour integer NOT NULL CHECK (jour BETWEEN 0 AND 6),
  debut time NOT NULL,
  fin time NOT NULL,
  duree_min integer NOT NULL CHECK (duree_min BETWEEN 5 AND 480),
  CHECK (fin > debut),
  PRIMARY KEY (fiche_id, jour, debut)
);

CREATE TABLE medias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proprietaire_id uuid NOT NULL REFERENCES utilisateurs(id),
  fiche_id uuid REFERENCES fiches(id) ON DELETE CASCADE,
  demande_id uuid REFERENCES demandes(id) ON DELETE CASCADE,
  usage text NOT NULL CHECK (usage IN ('logo','galerie','preuve','piece_jointe')),
  mime text NOT NULL,
  taille integer NOT NULL,
  fichier text NOT NULL,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','publie','refuse')),
  motif text,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON medias (fiche_id);

-- Livreurs (6)
CREATE TABLE profils_livreur (
  fiche_id uuid PRIMARY KEY REFERENCES fiches(id) ON DELETE CASCADE,
  type_prestataire text NOT NULL CHECK (type_prestataire IN ('independant','societe')),
  experience text,
  vehicules text[] NOT NULL,
  capacite_kg integer,
  colis text[] NOT NULL DEFAULT '{}',
  services text[] NOT NULL DEFAULT '{}',
  portees text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE livreur_zones (
  fiche_id uuid NOT NULL REFERENCES profils_livreur(fiche_id) ON DELETE CASCADE,
  zone_id uuid NOT NULL REFERENCES zones(id),
  sens text NOT NULL CHECK (sens IN ('depart','arrivee','les_deux')),
  PRIMARY KEY (fiche_id, zone_id)
);

-- Avis, favoris, recours (7.2, 8.2)
CREATE TABLE avis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  auteur_id uuid NOT NULL REFERENCES utilisateurs(id),
  note integer NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire text NOT NULL,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','publie','refuse')),
  motif text,
  reponse text,
  reponse_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fiche_id, auteur_id)
);
CREATE TABLE favoris (
  utilisateur_id uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  date timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, fiche_id)
);
ALTER TABLE signalements
  ADD avis_id uuid REFERENCES avis(id) ON DELETE SET NULL,
  ADD priorite integer NOT NULL DEFAULT 2 CHECK (priorite BETWEEN 1 AND 3),
  ADD decision text;
CREATE TABLE recours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auteur_id uuid NOT NULL REFERENCES utilisateurs(id),
  cible_type text NOT NULL CHECK (cible_type IN ('fiche','avis','contenu','media')),
  cible_id uuid NOT NULL,
  message text NOT NULL,
  statut text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert','accepte','rejete')),
  reponse text,
  date timestamptz NOT NULL DEFAULT now()
);

-- Notifications (7.4)
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  canal text NOT NULL CHECK (canal IN ('interne','courriel','sms')),
  categorie text NOT NULL CHECK (categorie IN ('transactionnel','promotion')),
  titre text NOT NULL,
  corps text NOT NULL,
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','envoyee','echec')),
  essais integer NOT NULL DEFAULT 0,
  lue_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications (statut, canal);
CREATE TABLE modeles_messages (cle text PRIMARY KEY, titre text NOT NULL, corps text NOT NULL);
CREATE TABLE parametres (cle text PRIMARY KEY, valeur jsonb NOT NULL);

-- Offres et visibilité (7.3)
CREATE TABLE offres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  nom text NOT NULL,
  prix_fcfa integer NOT NULL DEFAULT 0,
  duree_jours integer NOT NULL DEFAULT 30,
  droits jsonb NOT NULL,
  actif boolean NOT NULL DEFAULT true
);
INSERT INTO offres (code, nom, droits) VALUES ('gratuit', 'Référencement de base',
  '{"medias":5,"catalogue":10,"etablissements":3,"statistiques":false,"rendezVous":true,"sponsorise":false}');
CREATE TABLE abonnements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  offre_id uuid NOT NULL REFERENCES offres(id),
  statut text NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif','expire','suspendu')),
  debut date NOT NULL DEFAULT current_date,
  fin date NOT NULL,
  rappel_le timestamptz
);
CREATE UNIQUE INDEX ON abonnements (fiche_id) WHERE statut <> 'expire';
CREATE TABLE promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiche_id uuid NOT NULL REFERENCES fiches(id),
  zone_id uuid REFERENCES zones(id),
  categorie_id uuid REFERENCES categories(id),
  debut date NOT NULL,
  fin date NOT NULL,
  CHECK (fin >= debut),
  CHECK (zone_id IS NOT NULL OR categorie_id IS NOT NULL)
);
CREATE TABLE prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commercial_id uuid NOT NULL REFERENCES utilisateurs(id),
  nom text NOT NULL,
  contact text NOT NULL,
  statut text NOT NULL DEFAULT 'nouveau' CHECK (statut IN ('nouveau','contacte','interesse','converti','perdu')),
  notes text NOT NULL DEFAULT '',
  fiche_id uuid REFERENCES fiches(id),
  maj_le timestamptz NOT NULL DEFAULT now()
);

-- Terrain (8.1)
CREATE TABLE missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES utilisateurs(id),
  zone_id uuid NOT NULL REFERENCES zones(id),
  superviseur_id uuid NOT NULL REFERENCES utilisateurs(id),
  titre text NOT NULL,
  echeance date,
  statut text NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte','terminee','annulee')),
  cree_le timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE decisions DROP CONSTRAINT decisions_decision_check;
ALTER TABLE decisions ADD CONSTRAINT decisions_decision_check CHECK (decision IN ('publier','corriger','refuser','suspendre','fusionner'));

-- Statistiques
CREATE TABLE evenements (
  fiche_id uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('vue','recherche','clic_appel','clic_whatsapp','clic_itineraire','clic_partage')),
  date timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON evenements (fiche_id, date);
CREATE TABLE recherches_vides (q text, zone_id uuid, categorie_id uuid, date timestamptz NOT NULL DEFAULT now());

-- Import et intégrations
CREATE TABLE imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auteur_id uuid NOT NULL REFERENCES utilisateurs(id),
  nom_fichier text NOT NULL,
  lignes jsonb NOT NULL,
  statut text NOT NULL DEFAULT 'apercu' CHECK (statut IN ('apercu','applique','annule')),
  creees jsonb NOT NULL DEFAULT '[]',
  date timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE transferts (
  demande_id uuid PRIMARY KEY REFERENCES demandes(id),
  correlation_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','transmise','echec')),
  etat text,
  url_suivi text,
  erreur text,
  essais integer NOT NULL DEFAULT 0,
  maj_le timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE webhook_evenements (id text PRIMARY KEY, date timestamptz NOT NULL DEFAULT now());
