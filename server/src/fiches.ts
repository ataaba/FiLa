import { accesFiche, type Session } from './auth.js';
import type { Requeteur } from './db.js';
import { invalide } from './errors.js';
import type { FicheSaisie } from './schemas.js';

export const normaliser = (type: string, valeur: string) =>
  type === 'telephone' || type === 'whatsapp' ? valeur.replace(/\D/g, '') : valeur.trim().toLowerCase();

async function verifierReferences(c: Requeteur, f: FicheSaisie) {
  const zone = await c.query(`SELECT 1 FROM zones WHERE id = $1 AND type IN ('commune','quartier','village')`, [f.zoneId]);
  if (!zone.rowCount) throw invalide('Choisissez une commune, un quartier ou un village existant.');
  const ids = [...new Set(f.categorieIds)];
  const cats = await c.query('SELECT 1 FROM categories WHERE id = ANY($1) AND actif', [ids]);
  if (cats.rowCount !== ids.length) throw invalide('Catégorie inconnue ou désactivée.');
  const desservies = [...new Set(f.zonesDesserviesIds)];
  if (desservies.length && (await c.query('SELECT 1 FROM zones WHERE id = ANY($1)', [desservies])).rowCount !== desservies.length) {
    throw invalide('Zone desservie inconnue.');
  }
}

/** Reconstruit le texte de recherche (nom, activité, services, zones et variantes), sans accents. */
export async function indexer(c: Requeteur, ficheIds?: string[]) {
  await c.query(
    `UPDATE fiches f SET nom_recherche = lower(unaccent(f.nom)),
       qualite = (f.description <> '')::int + (f.gps IS NOT NULL)::int + (jsonb_array_length(f.horaires) > 0)::int
         + EXISTS (SELECT 1 FROM medias WHERE fiche_id = f.id AND usage = 'galerie' AND statut = 'publie')::int,
       texte_recherche = lower(unaccent(concat_ws(' ', f.nom, f.description,
       array_to_string(f.specialites, ' '), array_to_string(f.equipements, ' '),
       (SELECT string_agg(concat_ws(' ', c.nom, p.nom), ' ') FROM fiche_categories fc JOIN categories c ON c.id = fc.categorie_id
          LEFT JOIN categories p ON p.id = c.parent_id WHERE fc.fiche_id = f.id),
       (SELECT string_agg(concat_ws(' ', titre, description), ' ') FROM contenus WHERE fiche_id = f.id AND statut = 'publie'),
       (WITH RECURSIVE a AS (SELECT * FROM zones WHERE id = f.zone_id
           OR id IN (SELECT zone_id FROM fiche_zones WHERE fiche_id = f.id)
          UNION SELECT z.* FROM zones z JOIN a ON z.id = a.parent_id)
        SELECT string_agg(concat_ws(' ', nom, array_to_string(variantes, ' ')), ' ') FROM a WHERE type <> 'pays'))))
     WHERE $1::uuid[] IS NULL OR f.id = ANY($1)`, [ficheIds ?? null]);
}

async function ecrireListes(c: Requeteur, ficheId: string, f: FicheSaisie) {
  for (const t of ['fiche_categories', 'contacts', 'fiche_zones']) await c.query(`DELETE FROM ${t} WHERE fiche_id = $1`, [ficheId]);
  for (const [i, cat] of [...new Set(f.categorieIds)].entries()) {
    await c.query('INSERT INTO fiche_categories VALUES ($1,$2,$3)', [ficheId, cat, i]);
  }
  for (const zone of new Set(f.zonesDesserviesIds)) await c.query('INSERT INTO fiche_zones VALUES ($1,$2)', [ficheId, zone]);
  for (const [i, ct] of f.contacts.entries()) {
    await c.query(
      'INSERT INTO contacts (fiche_id, type, valeur, normalise, public, ordre) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
      [ficheId, ct.type, ct.valeur, normaliser(ct.type, ct.valeur), ct.public, i]);
  }
}

/** Livreur indépendant ou intervenant à domicile : l'adresse personnelle n'est jamais publique. */
export const protegerPosition = (c: Requeteur, ficheId: string) => c.query(
  `UPDATE fiches f SET adresse_privee = true WHERE f.id = $1 AND (
     (f.type = 'independant' AND f.intervention_domicile)
     OR EXISTS (SELECT 1 FROM profils_livreur p WHERE p.fiche_id = f.id AND p.type_prestataire = 'independant'))`, [ficheId]);

/** Colonnes saisies, dans un ordre commun à la création et à la modification. */
function colonnes(f: FicheSaisie): [string, unknown][] {
  return [
    ['nom', f.nom], ['type', f.type], ['description', f.description], ['zone_id', f.zoneId], ['repere', f.repere],
    ['adresse', f.adresse ?? null], ['adresse_privee', f.adressePrivee], ['gps_precision_m', f.gpsPrecisionM ?? null],
    ['intervention_domicile', f.interventionDomicile], ['reseaux', JSON.stringify(f.reseaux)],
    ['equipements', f.equipements], ['specialites', f.specialites], ['modalites_rdv', f.modalitesRdv ?? null],
    ['horaires', JSON.stringify(f.horaires)],
  ];
}

const POINT = (a: number) => `ST_SetSRID(ST_MakePoint($${a}::float8, $${a + 1}::float8), 4326)::geography`;

export async function creerFiche(
  c: Requeteur, f: FicheSaisie,
  meta: { statut: string; responsableId?: string; agentId?: string; organisationId?: string; source?: string },
): Promise<string> {
  await verifierReferences(c, f);
  const cols: [string, unknown][] = [...colonnes(f), ['statut', meta.statut], ['responsable_id', meta.responsableId ?? null],
    ['creee_par_agent_id', meta.agentId ?? null], ['organisation_id', meta.organisationId ?? null], ['source', meta.source ?? null]];
  const n = cols.length;
  const r = await c.query(
    `INSERT INTO fiches (${cols.map(([k]) => k).join(', ')}, gps) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}, ${POINT(n + 1)}) RETURNING id`,
    [...cols.map(([, v]) => v), f.gps?.lng ?? null, f.gps?.lat ?? null]);
  await ecrireListes(c, r.rows[0].id, f);
  await protegerPosition(c, r.rows[0].id);
  await indexer(c, [r.rows[0].id]);
  return r.rows[0].id;
}

export async function modifierFiche(c: Requeteur, ficheId: string, f: FicheSaisie, statut: string, verifiee: boolean) {
  await verifierReferences(c, f);
  const cols: [string, unknown][] = [...colonnes(f), ['statut', statut], ['verifiee', verifiee]];
  const n = cols.length;
  await c.query(
    `UPDATE fiches SET ${cols.map(([k], i) => `${k} = $${i + 2}`).join(', ')}, gps = ${POINT(n + 2)},
       maj_le = now(), version = version + 1 WHERE id = $1`,
    [ficheId, ...cols.map(([, v]) => v), f.gps?.lng ?? null, f.gps?.lat ?? null]);
  await ecrireListes(c, ficheId, f);
  await protegerPosition(c, ficheId);
  await indexer(c, [ficheId]);
}

/**
 * Lecture des fiches. `prive` ajoute les contacts non publics, l'adresse masquée et les champs de gestion :
 * à réserver aux gestionnaires, à l'agent auteur et au back-office.
 */
export async function lireFiches(c: Requeteur, ids: string[], prive: boolean, confirmationJours = 180) {
  if (!ids.length) return [];
  const { rows } = await c.query(
    `SELECT f.*, ST_Y(f.gps::geometry) AS lat, ST_X(f.gps::geometry) AS lng,
       coalesce(f.date_confirmation, f.maj_le) < now() - make_interval(days =>
         coalesce((SELECT (valeur #>> '{}')::int FROM parametres WHERE cle = 'fiches.confirmation_jours'), $3)) AS a_confirmer,
       ARRAY(SELECT categorie_id FROM fiche_categories WHERE fiche_id = f.id ORDER BY ordre) AS categories,
       ARRAY(SELECT zone_id FROM fiche_zones WHERE fiche_id = f.id) AS desservies,
       (SELECT coalesce(json_agg(json_build_object('type', type, 'valeur', valeur, 'public', public) ORDER BY ordre), '[]')
          FROM contacts WHERE fiche_id = f.id AND (public OR $2)) AS contacts,
       ARRAY(SELECT '/api/v1/media/' || id FROM medias WHERE fiche_id = f.id AND usage = 'galerie' AND statut = 'publie' ORDER BY cree_le) AS photos,
       (SELECT '/api/v1/media/' || id FROM medias WHERE fiche_id = f.id AND usage = 'logo' AND statut = 'publie' ORDER BY cree_le DESC LIMIT 1) AS logo,
       (SELECT json_build_object('moyenne', round(avg(note), 1), 'nombre', count(*)) FROM avis WHERE fiche_id = f.id AND statut = 'publie') AS notes
     FROM fiches f WHERE f.id = ANY($1) ORDER BY array_position($1::uuid[], f.id)`,
    [ids, prive, confirmationJours]);
  return rows.map((r) => {
    // Adresse d'un intervenant à domicile : jamais publique, position comprise.
    const masque = r.adresse_privee && !prive;
    return {
      id: r.id as string,
      nom: r.nom as string,
      type: r.type as string,
      description: r.description as string,
      categorieIds: r.categories as string[],
      zoneId: r.zone_id as string,
      repere: masque ? '' : (r.repere as string),
      adresse: masque ? undefined : (r.adresse ?? undefined),
      adressePrivee: r.adresse_privee as boolean,
      gps: masque || r.lat === null ? undefined : { lat: r.lat as number, lng: r.lng as number },
      zonesDesserviesIds: r.desservies as string[],
      interventionDomicile: r.intervention_domicile as boolean,
      contacts: r.contacts as FicheSaisie['contacts'],
      reseaux: r.reseaux as FicheSaisie['reseaux'],
      equipements: r.equipements as string[],
      specialites: r.specialites as string[],
      modalitesRdv: (r.modalites_rdv ?? undefined) as string | undefined,
      horaires: r.horaires as FicheSaisie['horaires'],
      disponibilite: r.disponibilite as string,
      disponibiliteMaj: r.disponibilite_maj?.toISOString() as string | undefined,
      fermeture: r.fermeture as string,
      statut: r.statut as string,
      verifiee: r.verifiee as boolean,
      dateConfirmation: r.date_confirmation?.toISOString().slice(0, 10) as string | undefined,
      aConfirmer: r.a_confirmer as boolean,
      logo: (r.logo ?? undefined) as string | undefined,
      photos: r.photos as string[],
      notes: { moyenne: r.notes.moyenne === null ? null : Number(r.notes.moyenne), nombre: r.notes.nombre as number },
      dateMaj: r.maj_le.toISOString().slice(0, 10) as string,
      version: r.version as number,
      ...(prive && {
        gpsPrecisionM: (r.gps_precision_m ?? undefined) as number | undefined,
        responsableId: r.responsable_id as string | null,
        organisationId: (r.organisation_id ?? undefined) as string | undefined,
        creeeParAgentId: (r.creee_par_agent_id ?? undefined) as string | undefined,
        motifDecision: (r.motif_decision ?? undefined) as string | undefined,
      }),
    };
  });
}

/** Fiche publiée, ou gérée par le compte connecté. */
export async function voitEnPrive(c: Requeteur, session: Session | null, ficheId: string, backOffice: boolean) {
  if (!session) return false;
  if (backOffice || (await accesFiche(c, session.id, ficheId))) return true;
  return !!(await c.query(`SELECT 1 FROM fiches WHERE id = $1 AND creee_par_agent_id = $2 AND statut <> 'publiee'`, [ficheId, session.id])).rowCount;
}
