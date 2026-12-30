-- Connexion par mot de passe : aucun fournisseur SMS n'est disponible.
ALTER TABLE utilisateurs
  ADD mot_de_passe text,
  ADD contact_confirme boolean NOT NULL DEFAULT true,
  ADD code_confirmation text,
  ADD echecs_connexion integer NOT NULL DEFAULT 0,
  ADD bloque_jusqu_a timestamptz;
