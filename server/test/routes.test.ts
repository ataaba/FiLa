/* Parcours des autres routes : chacune doit répondre avec succès sur un cas courant. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { preparer } from './outils.js';

let m: Awaited<ReturnType<typeof preparer>>;
const carte = createServer((_req, res) => res.end(JSON.stringify([{ display_name: 'Médina, Dakar', lat: '14.68', lon: '-17.45' }])));
before(async () => {
  await new Promise<void>((pret) => carte.listen(0, '127.0.0.1', pret));
  const { port } = carte.address() as { port: number };
  m = await preparer('fila_test_routes', { METRICS_TOKEN: 'jeton-metriques', GEOCODE_URL: `http://127.0.0.1:${port}` });
});
after(async () => { await m.fermer(); carte.close(); });

type Methode = Parameters<typeof m.appeler>[0];
async function ok(methode: Methode, chemin: string, jeton?: string, corps?: object) {
  const r = await m.appeler(methode, chemin, jeton, corps);
  assert.ok(r.statut < 300, `${methode} ${chemin} : ${r.statut} ${r.texte}`);
  return r.corps;
}

describe('toutes les routes', () => {
  it('répond sur les parcours restants', async () => {
    const { ref } = m;
    const sup = await m.connecter('super@fila.example');
    const admin = await m.connecter('admin@fila.example');
    const modo = await m.connecter('moderation@fila.example');
    const pro = await m.connecter('+221770000001');
    const agent = await m.connecter('+221770000002');
    const chef = await m.connecter('+221770000003');
    const vente = await m.connecter('+221770000004');
    const livreur = await m.connecter('+221770000005');
    const client = await m.connecter('+221770000006');

    await ok('GET', '/health');
    assert.equal((await ok('GET', '/geocode?q=medina', client))[0].lat, 14.68);
    await m.app.inject({ url: '/api/v1/metrics', headers: { authorization: 'Bearer jeton-metriques' } });

    // Compte
    await ok('PATCH', '/me', client, { nom: 'Mariama', preferences: { promotions: true } });
    await ok('POST', '/me/recovery-contact/request', client, { contact: 'secours@fila.example' });
    await ok('POST', '/me/recovery-contact/confirm', client, { contact: 'secours@fila.example', code: m.dernierCode('secours@fila.example') });

    // Référentiels
    await ok('GET', '/categories');
    await ok('GET', '/locations');
    const cat = await ok('POST', '/categories', admin, { nom: 'Tailleurs de pierre', parentId: ref.artisanat });
    await ok('PATCH', `/categories/${cat.id}`, admin, { ordre: 3 });
    const cat2 = await ok('POST', '/categories', admin, { nom: 'Marbriers', parentId: ref.artisanat });
    await ok('POST', `/categories/${cat2.id}/merge`, admin, { cibleId: cat.id });
    const zone = await ok('POST', '/locations', admin, { nom: 'Gueule Tapée', type: 'quartier', parentId: ref.plateau });
    await ok('PATCH', `/locations/${zone.id}`, admin, { variantes: ['Gueule-Tapee'] });

    // Annuaire et espace professionnel
    await ok('GET', '/search/suggest?q=boul');
    await ok('POST', `/listings/${ref.boul}/events`, undefined, { type: 'clic_appel' });
    await ok('POST', `/listings/${ref.boul}/confirm`, pro);
    await ok('GET', `/me/listings/${ref.boul}/content`, pro);
    const contenu = await ok('POST', `/listings/${ref.boul}/content`, pro, { type: 'service', titre: 'Pain', description: 'Baguettes', prixFcfa: 150 });
    await ok('GET', `/listings/${ref.boul}/content`);
    await ok('DELETE', `/content/${contenu.id}`, pro);
    const org = await ok('POST', '/organisations', pro, { nom: 'Ndiaga SARL' });
    const membre = await ok('PUT', `/organisations/${org.id}/members`, pro, { contact: '+221770000006', droit: 'collaborateur' });
    const organisations = await ok('GET', '/me/organisations', pro);
    const clientId = (await ok('GET', '/auth/me', client)).id;
    assert.ok(membre && organisations);
    await ok('DELETE', `/organisations/${org.id}/members/${clientId}`, pro);
    const brouillon = await ok('POST', '/listings', pro, {
      soumettre: false, nom: 'Essai', categorieIds: [ref.commerces], zoneId: ref.medina, repere: 'Ici',
    });
    await ok('DELETE', `/listings/${brouillon.id}`, pro);
    await ok('PUT', `/listings/${ref.livreur}/courier`, livreur, {
      typePrestataire: 'independant', vehicules: ['moto'], services: ['colis'], portees: ['locale'],
      zones: [{ zoneId: ref.plateau, sens: 'les_deux' }],
    });
    await ok('GET', `/listings/${ref.livreur}/courier`);

    // Demandes, favoris, avis, notifications
    const d = await ok('POST', '/requests', client, {
      type: 'devis', ficheId: ref.boul, moyenContact: 'courriel', description: 'Gâteau', reponses: { quantite: '1' },
    });
    await ok('GET', '/requests', client);
    const piece = await m.televerser(`/requests/${d.id}/attachments`, client, 'plan.pdf', Buffer.from('%PDF-1.4 plan'));
    assert.equal(piece.statut, 201);
    await ok('PUT', `/favorites/${ref.boul}`, client);
    await ok('DELETE', `/favorites/${ref.boul}`, client);
    const avis = await ok('POST', '/reviews', client, { ficheId: ref.menu, note: 4, commentaire: 'Bon travail' });
    await ok('DELETE', `/reviews/${avis.id}`, client);
    const notes = await ok('GET', '/notifications', pro);
    await ok('POST', `/notifications/${(notes.items ?? notes)[0].id}/read`, pro);

    // Médias
    const image = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#0a0' } }).png().toBuffer();
    const media = await m.televerser(`/listings/${ref.boul}/media?usage=galerie&droitsConfirmes=1`, pro, 'a.png', image);
    assert.equal(media.statut, 201);
    await ok('GET', `/me/listings/${ref.boul}/media`, pro);
    await ok('GET', `/media/${media.corps.id}`, pro);
    await ok('DELETE', `/media/${media.corps.id}`, pro);

    // Offres et prospects
    const offres = await ok('GET', '/offers');
    await ok('PUT', '/admin/offers', admin, {
      code: 'essentielle', nom: 'Essentielle', prixFcfa: 5000, dureeJours: 30,
      droits: { medias: 20, catalogue: 50, etablissements: 1, statistiques: true, rendezVous: true, sponsorise: false },
    });
    const offre = (await ok('GET', '/offers') as { id: string; code: string }[]).find((o) => o.code === 'essentielle')!;
    assert.ok(offres);
    const abo = await ok('POST', '/admin/subscriptions', admin, { ficheId: ref.boul, offreId: offre.id });
    await ok('PATCH', `/admin/subscriptions/${abo.id}`, admin, { renouveler: true });
    await ok('GET', '/me/subscriptions', pro);
    const prospect = await ok('POST', '/sales/prospects', vente, { nom: 'Salon Binta', contact: '+221771234567' });
    await ok('PUT', `/sales/prospects/${prospect.id}`, vente, { nom: 'Salon Binta', contact: '+221771234567', statut: 'contacte' });
    await ok('GET', '/sales/prospects', vente);

    // Terrain
    await ok('GET', '/collections', agent);
    await ok('GET', `/collections/existing?zoneId=${ref.medina}`, agent);
    const agentId = (await ok('GET', '/auth/me', agent)).id;
    await ok('PUT', `/field/agents/${agentId}/zones`, chef, { zonesIds: [ref.plateau, ref.medina] });
    const mission = await ok('POST', '/field/missions', chef, { agentId, zoneId: ref.medina, titre: 'Recensement' });
    await ok('PATCH', `/field/missions/${mission.id}`, chef, { statut: 'terminee' });
    await ok('GET', '/field/missions', chef);

    // Modération et administration
    await ok('POST', `/listings/${ref.menu}/reports`, client, { motif: 'Adresse inexacte' });
    const signalements = await ok('GET', '/admin/reports', modo);
    await ok('PATCH', `/admin/reports/${(signalements.items ?? signalements)[0].id}`, modo, { statut: 'traite', decision: 'Vérifié' });
    await ok('GET', '/admin/claims', admin);
    await ok('GET', '/admin/moderation/avis', modo);
    await ok('GET', '/admin/appeals', modo);
    await ok('GET', '/admin/users', admin);
    await ok('GET', '/admin/templates', admin);
    await ok('PUT', '/admin/templates/demande_maj', admin, { titre: 'Demande', corps: 'Votre demande a changé.' });
    await ok('POST', '/admin/announcements', admin, { titre: 'Nouveau', corps: 'FiLa évolue.' });
    await ok('GET', '/admin/settings', sup);

    // Import et export
    const csv = Buffer.from('nom;categorie;zone;repere\nAtelier Koné;Menuisiers;Médina;Rue 3\n');
    const apercu = await m.televerser('/admin/imports', admin, 'f.csv', csv);
    assert.equal(apercu.statut, 201);
    for (const format of ['csv', 'xlsx']) {
      await ok('GET', `/admin/export/listings.csv?format=${format}`, admin);
      await ok('GET', `/me/export/listings.csv?format=${format}`, pro);
      await ok('GET', `/admin/statistics.csv?format=${format}`, admin);
    }

    await ok('POST', '/auth/logout', client);
  });
});
