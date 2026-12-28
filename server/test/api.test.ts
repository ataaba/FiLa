/*
 * Tests d'intégration sur une vraie base PostGIS, recréée à chaque exécution.
 * Prérequis : docker compose up -d
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { preparer } from './outils.js';

let m: Awaited<ReturnType<typeof preparer>>;
let appeler: typeof m.appeler, connecter: typeof m.connecter, ref: typeof m.ref;
let prestataire: string, agent: string, admin: string, autre: string;

const saisie = (extra: object = {}) => ({
  nom: 'Couture Sokhna', description: 'Retouches.', categorieIds: [ref.artisanat], zoneId: ref.plateau, repere: 'Rue Carnot',
  contacts: [{ type: 'telephone', valeur: '+221 70 000 00 44', public: true }], horaires: [], ...extra,
});

before(async () => {
  m = await preparer('fila_test_socle');
  ({ appeler, connecter, ref } = m);
  prestataire = await connecter('+221770000001');
  agent = await connecter('+221770000002');
  admin = await connecter('admin@fila.example');
  autre = await connecter('nouveau@fila.example');
});

after(() => m?.fermer());

describe('annuaire public', () => {
  it('cherche par activité et commune, sans accents', async () => {
    const r = await appeler('GET', '/search?q=boulangerie+medina');
    assert.equal(r.corps.total, 1);
    assert.equal(r.corps.items[0].id, ref.boul);
  });

  it('filtre par zone et catégorie parentes', async () => {
    const r = await appeler('GET', `/search?zoneId=${ref.plateau}&categorieId=${ref.commerces}`);
    assert.deepEqual(r.corps.items.map((f: { id: string }) => f.id), [ref.boul]);
  });

  it('accepte les filtres ouvert, distance et une page hors limite', async () => {
    assert.equal((await appeler('GET', '/search?ouvert=1')).statut, 200);
    const proche = await appeler('GET', '/search?lat=14.68&lng=-17.45&rayonKm=2');
    assert.equal(proche.corps.total, 1);
    const loin = await appeler('GET', '/search?page=9');
    assert.deepEqual([loin.corps.total, loin.corps.items.length], [4, 0]);
  });

  it('n’expose ni contacts privés ni champs de gestion', async () => {
    const { corps } = await appeler('GET', `/listings/${ref.boul}`);
    assert.equal(corps.contacts.length, 1);
    assert.ok(!('responsableId' in corps));
    assert.equal((await appeler('GET', `/listings/${ref.boul}`, prestataire)).corps.contacts.length, 2);
  });
});

describe('authentification', () => {
  it('bloque après cinq codes faux', async () => {
    const contact = 'brute@fila.example';
    await appeler('POST', '/auth/request-code', undefined, { contact });
    const bon = m.dernierCode(contact);
    const faux = bon === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await appeler('POST', '/auth/verify', undefined, { contact, code: faux });
    assert.equal((await appeler('POST', '/auth/verify', undefined, { contact, code: bon })).statut, 401);
  });
});

describe('droits et cycle de vie', () => {
  const corpsBoulangerie = async (extra: object) => {
    const { corps } = await appeler('GET', `/listings/${ref.boul}`, prestataire);
    const { nom, description, categorieIds, zoneId, repere, gps, contacts, horaires } = corps;
    return { nom, description, categorieIds, zoneId, repere, gps, contacts, horaires, soumettre: true, ...extra };
  };

  it('interdit de modifier la fiche d’un autre', async () => {
    const r = await appeler('PUT', `/listings/${ref.boul}`, autre, await corpsBoulangerie({}));
    assert.equal(r.statut, 403);
  });

  it('refuse l’administration aux autres rôles et aux anonymes', async () => {
    assert.equal((await appeler('GET', '/admin/listings', prestataire)).statut, 403);
    assert.equal((await appeler('GET', '/admin/listings')).statut, 401);
  });

  it('garde en ligne après une modification mineure, revalide après un changement de nom', async () => {
    const mineure = await appeler('PUT', `/listings/${ref.boul}`, prestataire, await corpsBoulangerie({ description: 'Nouveau texte' }));
    assert.deepEqual([mineure.corps.statut, mineure.corps.verifiee], ['publiee', true]);
    const sensible = await appeler('PUT', `/listings/${ref.boul}`, prestataire, await corpsBoulangerie({ nom: 'Autre nom' }));
    assert.deepEqual([sensible.corps.statut, sensible.corps.verifiee], ['soumise', false]);
    assert.equal((await appeler('GET', `/listings/${ref.boul}`)).statut, 404);
  });

  it('attribue une fiche revendiquée seulement après accord', async () => {
    const demande = await appeler('POST', `/listings/${ref.menu}/claim`, autre, { message: 'C’est mon atelier.' });
    assert.equal(demande.statut, 201);
    assert.equal((await appeler('GET', '/me/listings', autre)).corps.length, 0);
    await appeler('POST', `/admin/claims/${demande.corps.id}/decision`, admin, { accepter: true });
    assert.equal((await appeler('GET', '/me/listings', autre)).corps.length, 1);
  });

  it('révoque les sessions d’un compte suspendu', async () => {
    const jeton = await connecter('suspendu@fila.example');
    const { id } = (await appeler('GET', '/auth/me', jeton)).corps;
    await appeler('PATCH', `/admin/users/${id}`, admin, { statut: 'suspendu' });
    assert.equal((await appeler('GET', '/auth/me', jeton)).statut, 401);
  });
});

describe('collecte et validation', () => {
  const envoi = () => ({ cleClient: 'appareil-0001', consentementDate: '2026-12-28', fiche: saisie() });

  it('ne crée pas de doublon au nouvel essai, et ne publie pas sans validation', async () => {
    const premier = await appeler('POST', '/collections', agent, envoi());
    assert.equal(premier.statut, 201);
    const second = await appeler('POST', '/collections', agent, envoi());
    assert.deepEqual([second.statut, second.corps.ficheId], [200, premier.corps.ficheId]);
    const { ficheId } = premier.corps;
    assert.equal((await appeler('GET', `/listings/${ficheId}`)).statut, 404);

    const refus = await appeler('POST', `/admin/listings/${ficheId}/decision`, admin, { decision: 'corriger' });
    assert.equal(refus.statut, 400);
    const ok = await appeler('POST', `/admin/listings/${ficheId}/decision`, admin, { decision: 'publier' });
    assert.equal(ok.corps.statut, 'publiee');
    assert.equal((await appeler('GET', `/admin/listings/${ficheId}/decisions`, admin)).corps.length, 1);
  });

  it('permet à l’agent de corriger sa fiche à la demande de l’administrateur', async () => {
    const fiche = saisie({ nom: 'Atelier Ba', contacts: [] });
    const c = (await appeler('POST', '/collections', agent, { ...envoi(), cleClient: 'appareil-0003', fiche })).corps;
    assert.equal((await appeler('PUT', `/collections/${c.id}`, agent, { fiche })).statut, 409);
    await appeler('POST', `/admin/listings/${c.ficheId}/decision`, admin, { decision: 'corriger', motif: 'Repère imprécis.' });
    const r = await appeler('PUT', `/collections/${c.id}`, agent, { fiche: { ...fiche, repere: 'Rue Carnot, n° 4' } });
    assert.equal(r.corps.statut, 'soumise');
  });

  it('refuse une zone non affectée et une collecte par un prestataire', async () => {
    const hors = { ...envoi(), cleClient: 'appareil-0002', fiche: saisie({ zoneId: ref.parcelles }) };
    assert.equal((await appeler('POST', '/collections', agent, hors)).statut, 403);
    assert.equal((await appeler('POST', '/collections', prestataire, envoi())).statut, 403);
  });

  it('rejette les données invalides', async () => {
    const r = await appeler('POST', '/listings', prestataire, { ...saisie({ nom: '' }), soumettre: true });
    assert.equal(r.statut, 400);
    assert.equal(r.corps.erreur.code, 'donnees_invalides');
  });
});
