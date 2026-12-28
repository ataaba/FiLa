/* Scénarios de recette (cahier des charges, 11) pour les modules ajoutés au socle. */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as createTcp } from 'node:net';
import { after, before, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { Secret, TOTP } from 'otpauth';
import sharp from 'sharp';
import { creerSurveillance, entretien, envoyerNotifications } from '../src/taches.js';
import { preparer } from './outils.js';

let m: Awaited<ReturnType<typeof preparer>>;
let ref: typeof m.ref, appeler: typeof m.appeler, connecter: typeof m.connecter;
let prestataire: string, agent: string, admin: string, superAdmin: string, moderateur: string, superviseur: string,
  commercial: string, livreur: string, client: string, client2: string;

// Faux Yobou Colis, conforme à son API réelle. Le premier envoi « aboutit » mais la réponse se perd.
const recus: { orderReference: string; instructions: string; recipient: { name: string } }[] = [];
let connexions = 0;
const yobou = createServer((req, res) => {
  let brut = '';
  req.on('data', (d) => (brut += d));
  req.on('end', () => {
    const repondre = (statut: number, corps: object) => res.writeHead(statut, { 'content-type': 'application/json' }).end(JSON.stringify(corps));
    if (req.url === '/auth/login') return repondre(200, { accessToken: `jeton-${++connexions}` });
    assert.equal(req.url, '/portal/shipments');
    assert.match(String(req.headers.authorization), /^Bearer jeton-/);
    recus.push(JSON.parse(brut));
    const expedition = { reference: 'EXP-1', parcels: [{ trackingNumber: 'YB-123', publicToken: 'abc', status: 'REGISTERED' }] };
    if (recus.length === 1) return repondre(500, {});
    return repondre(409, { message: 'Commande déjà expédiée : EXP-1', shipment: expedition });
  });
});

before(async () => {
  await new Promise<void>((ok) => yobou.listen(0, '127.0.0.1', ok));
  const { port } = yobou.address() as { port: number };
  m = await preparer('fila_test_modules', {
    YOBOU_URL: `http://127.0.0.1:${port}`, YOBOU_TENANT: 'demo-express', YOBOU_EMAIL: 'fila@fila.example', YOBOU_PASSWORD: 'mot-de-passe',
    YOBOU_WEBHOOK_SECRET: 'secret-webhook', YOBOU_TRACKING_URL: 'https://suivi.example/suivi',
  });
  ({ ref, appeler, connecter } = m);
  [prestataire, agent, admin, superAdmin, moderateur, superviseur, commercial, livreur, client, client2] = await Promise.all([
    '+221770000001', '+221770000002', 'admin@fila.example', 'super@fila.example', 'moderation@fila.example',
    '+221770000003', '+221770000004', '+221770000005', '+221770000006', 'autre.client@fila.example',
  ].map((c) => connecter(c)));
});
after(async () => {
  yobou.close();
  await m?.fermer();
});

const ok = (r: { statut: number; texte: string }, attendu = 200) => assert.equal(r.statut, attendu, r.texte);

describe('livreurs', () => {
  it('filtre par zone, véhicule et disponibilité, sans position exacte', async () => {
    const base = `/couriers?zoneDepartId=${ref.medina}&zoneArriveeId=${ref.parcelles}&vehicule=moto`;
    let r = await appeler('GET', base);
    ok(r);
    assert.equal(r.corps.total, 1);
    assert.equal(r.corps.items[0].gps, undefined);
    assert.equal(r.corps.items[0].repere, '');
    assert.equal((await appeler('GET', `/couriers?zoneDepartId=${ref.parcelles}`)).corps.total, 0);
    assert.equal((await appeler('GET', `${base}&disponible=1`)).corps.total, 0);
    ok(await appeler('PATCH', `/listings/${ref.livreur}/state`, livreur, { disponibilite: 'disponible' }));
    r = await appeler('GET', `${base}&disponible=1&capaciteMinKg=20&service=colis`);
    assert.equal(r.corps.total, 1);
    assert.ok(r.corps.items[0].disponibiliteMaj);
  });
});

describe('confidentialité du livreur', () => {
  it('reste masqué même après une modification qui demande le contraire', async () => {
    const r = await appeler('PUT', `/listings/${ref.livreur}`, livreur, {
      nom: 'Ousmane Express', categorieIds: [ref.coursiers], zoneId: ref.medina, repere: 'Chez moi', adressePrivee: false,
      gps: { lat: 14.68, lng: -17.45 }, contacts: [{ type: 'whatsapp', valeur: '+221 77 000 00 55', public: true }], soumettre: false,
    });
    ok(r);
    const publique = (await appeler('GET', `/listings/${ref.livreur}`)).corps;
    assert.deepEqual([publique.gps, publique.repere], [undefined, '']);
  });
});

describe('demande de livraison et Yobou Colis', () => {
  let demande: string;
  const corps = () => ({
    type: 'livraison', ficheId: ref.livreur, cleClient: 'form-000001', moyenContact: '+221 77 000 00 06',
    collecte: { adresse: 'Rue 10, Médina' }, destination: { adresse: 'Unité 7, Parcelles' }, colis: { type: 'documents' },
    destinataire: { nom: 'Fatou Diallo', telephone: '+221 (77) 123-45-67' },
  });

  it('atteint le livreur choisi et ses statuts évoluent', async () => {
    const r = await appeler('POST', '/requests', client, corps());
    ok(r, 201);
    demande = r.corps.id;
    assert.equal((await appeler('POST', '/requests', client, corps())).corps.id, demande);
    assert.equal((await appeler('GET', '/requests/received', livreur)).corps.length, 1);
    ok(await appeler('GET', `/requests/${demande}`, client2), 404);
    ok(await appeler('GET', `/requests/${demande}`, admin), 404);
    assert.equal((await appeler('GET', `/requests/${demande}`, livreur)).corps.statut, 'consultee');
    ok(await appeler('POST', `/requests/${demande}/actions`, client, { action: 'proposer', message: 'x' }), 403);
    ok(await appeler('POST', `/requests/${demande}/actions`, livreur, { action: 'accepter' }));
    assert.equal((await appeler('GET', `/requests/${demande}`, client)).corps.historique.length, 3);
  });

  it('transmet à Yobou Colis et retrouve l’expédition au nouvel essai, sans doublon', async () => {
    const url = `/requests/${demande}/transfer`;
    ok(await appeler('POST', url, client, {}), 400);
    ok(await appeler('POST', url, livreur, { consentement: true }), 403);
    ok(await appeler('POST', url, client, { consentement: true }), 503);
    const r = await appeler('POST', url, client, { consentement: true });
    ok(r);
    assert.deepEqual([r.corps.reference, r.corps.numeroSuivi, r.corps.urlSuivi], ['EXP-1', 'YB-123', 'https://suivi.example/suivi/abc']);
    ok(await appeler('POST', url, client, { consentement: true }));
    assert.equal(recus.length, 2);
    assert.equal(recus[0].orderReference, recus[1].orderReference);
    assert.match(recus[0].instructions, /^ENLÈVEMENT : Rue 10, Médina/);
    assert.equal(recus[0].recipient.name, 'Fatou Diallo');
  });

  it('vérifie la signature du webhook et ignore rejeux et messages périmés', async () => {
    const envoyer = (idEvt: string, status: string, occurredAt: string, secret = 'secret-webhook') => {
      const corps = JSON.stringify({ id: idEvt, type: 'parcel.status_changed', occurredAt, status, trackingNumber: 'YB-123', reference: 'EXP-1', orderReference: recus[0].orderReference });
      const t = Math.floor(Date.now() / 1000);
      return m.app.inject({ method: 'POST', url: '/api/v1/webhooks/yobou', payload: corps, headers: {
        'content-type': 'application/json', 'x-yobou-event': idEvt,
        'x-yobou-signature': `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${corps}`).digest('hex')}`,
      } });
    };
    assert.equal((await envoyer('e1', 'DELIVERED', '2026-12-28T10:00:00.000Z', 'mauvais')).statusCode, 401);
    assert.equal((await envoyer('e1', 'DELIVERED', '2026-12-28T10:00:00.000Z')).statusCode, 200);
    assert.equal((await envoyer('e1', 'DELIVERED', '2026-12-28T10:00:00.000Z')).statusCode, 200);
    assert.equal((await envoyer('e0', 'IN_TRANSIT', '2026-12-28T08:00:00.000Z')).statusCode, 200);
    assert.equal((await appeler('GET', `/requests/${demande}`, client)).corps.transfert.etat, 'DELIVERED');
  });
});

describe('rendez-vous et devis', () => {
  const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const jour = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

  it('empêche la double réservation d’un créneau', async () => {
    ok(await appeler('PUT', `/listings/${ref.boul}/slot-rules`, prestataire, { regles: [{ jour, debut: '09:00', fin: '10:00', dureeMin: 30 }] }));
    const libres = (await appeler('GET', `/listings/${ref.boul}/slots?date=${date}`)).corps;
    assert.equal(libres.length, 2);
    const demander = (j: string) => appeler('POST', '/requests', j,
      { type: 'rendez_vous', ficheId: ref.boul, debut: libres[0].debut, moyenContact: 'courriel' });
    const [a, b] = [await demander(client), await demander(client2)];
    ok(a, 201);
    ok(b, 201);
    ok(await appeler('POST', `/requests/${a.corps.id}/actions`, prestataire, { action: 'accepter' }));
    ok(await appeler('POST', `/requests/${b.corps.id}/actions`, prestataire, { action: 'accepter' }), 409);
    ok(await appeler('POST', `/requests/${b.corps.id}/actions`, prestataire, { action: 'refuser' }));
    assert.equal((await appeler('GET', `/listings/${ref.boul}/slots?date=${date}`)).corps.length, 1);
    ok(await demander(client2), 409);
  });

  it('adapte le devis à la catégorie', async () => {
    ok(await appeler('PATCH', `/categories/${ref.boulangerie}`, admin,
      { champsDevis: [{ cle: 'quantite', libelle: 'Quantité', obligatoire: true }] }));
    const devis = { type: 'devis', ficheId: ref.boul, moyenContact: 'courriel', description: 'Pains pour un mariage' };
    ok(await appeler('POST', '/requests', client, devis), 400);
    ok(await appeler('POST', '/requests', client, { ...devis, reponses: { quantite: '200' } }), 201);
  });
});

describe('avis, modération et favoris', () => {
  it('publie après modération, permet réponse, signalement et recours', async () => {
    ok(await appeler('POST', '/reviews', prestataire, { ficheId: ref.boul, note: 5, commentaire: 'Moi' }), 403);
    const a = await appeler('POST', '/reviews', client, { ficheId: ref.boul, note: 4, commentaire: 'Très bon pain.' });
    ok(a, 201);
    ok(await appeler('POST', '/reviews', client, { ficheId: ref.boul, note: 1, commentaire: 'Encore' }), 409);
    assert.equal((await appeler('GET', `/listings/${ref.boul}/reviews`)).corps.length, 0);
    ok(await appeler('POST', `/admin/moderation/avis/${a.corps.id}`, client, { publier: true }), 403);
    ok(await appeler('POST', `/admin/moderation/avis/${a.corps.id}`, moderateur, { publier: true }));
    ok(await appeler('PUT', `/reviews/${a.corps.id}/response`, prestataire, { reponse: 'Merci !' }));
    assert.equal((await appeler('GET', `/listings/${ref.boul}`)).corps.notes.nombre, 1);
    ok(await appeler('POST', `/listings/${ref.boul}/reports`, prestataire, { motif: 'Abusif', avisId: a.corps.id }), 201);
    ok(await appeler('POST', `/admin/moderation/avis/${a.corps.id}`, moderateur, { publier: false, motif: 'Hors sujet' }));
    ok(await appeler('POST', '/appeals', client2, { cibleType: 'avis', cibleId: a.corps.id, message: 'Injuste' }), 404);
    const recours = await appeler('POST', '/appeals', client, { cibleType: 'avis', cibleId: a.corps.id, message: 'Injuste' });
    ok(recours, 201);
    ok(await appeler('POST', `/admin/appeals/${recours.corps.id}`, moderateur, { accepter: true, reponse: 'Rétabli' }));
    assert.equal((await appeler('GET', `/listings/${ref.boul}/reviews`)).corps.length, 1);
  });

  it('garde les favoris privés au compte', async () => {
    ok(await appeler('PUT', `/favorites/${ref.boul}`, client));
    assert.equal((await appeler('GET', '/favorites', client)).corps.length, 1);
    assert.equal((await appeler('GET', '/favorites', client2)).corps.length, 0);
    ok(await appeler('GET', '/favorites'), 401);
  });
});

describe('médias et catalogue', () => {
  it('filtre le contenu réel, recompresse et attend la modération', async () => {
    const url = `/listings/${ref.boul}/media?usage=galerie&droitsConfirmes=1`;
    const faux = await m.televerser(url, prestataire, 'photo.jpg', Buffer.from('<script>alert(1)</script>'));
    assert.equal(faux.statut, 400);
    const image = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#026644' } }).jpeg().toBuffer();
    assert.equal((await m.televerser(url, client, 'a.jpg', image)).statut, 403);
    const r = await m.televerser(url, prestataire, 'a.jpg', image);
    assert.equal(r.statut, 201);
    ok(await appeler('GET', `/media/${r.corps.id}`), 404);
    ok(await appeler('POST', `/admin/moderation/media/${r.corps.id}`, moderateur, { publier: true }));
    const vu = await appeler('GET', `/media/${r.corps.id}`);
    ok(vu);
    assert.equal(vu.entetes['content-type'], 'image/webp');
    assert.equal((await appeler('GET', `/listings/${ref.boul}`)).corps.photos.length, 1);
  });

  it('réserve les justificatifs à leur auteur et aux vérificateurs', async () => {
    ok(await appeler('POST', `/listings/${ref.menu}/claim`, client2, { message: 'Mon atelier' }), 201);
    const r = await m.televerser(`/listings/${ref.menu}/media?usage=preuve&droitsConfirmes=1`, client2, 'p.pdf', Buffer.from('%PDF-1.4 preuve'));
    assert.equal(r.statut, 201);
    ok(await appeler('GET', `/media/${r.corps.id}`), 404);
    ok(await appeler('GET', `/media/${r.corps.id}`, client), 404);
    ok(await appeler('GET', `/media/${r.corps.id}`, client2));
    ok(await appeler('GET', `/media/${r.corps.id}`, moderateur));
  });

  it('rend un service publié cherchable', async () => {
    const c = await appeler('POST', `/listings/${ref.boul}/content`, prestataire, { type: 'produit', titre: 'Croissants au beurre', prixFcfa: 500 });
    ok(c, 201);
    assert.equal((await appeler('GET', '/search?q=croissants')).corps.total, 0);
    ok(await appeler('POST', `/admin/moderation/content/${c.corps.id}`, moderateur, { publier: true }));
    assert.equal((await appeler('GET', '/search?q=croissants')).corps.total, 1);
    assert.equal((await appeler('GET', '/search?q=croisants')).corps.total, 1);
    const vide = await appeler('GET', '/search?q=menuizerie+xyz');
    assert.equal(vide.corps.total, 0);
  });
});

describe('abonnements et mise en avant', () => {
  it('suit les droits de l’offre et identifie l’annonce sponsorisée', async () => {
    ok(await appeler('GET', `/listings/${ref.boul}/stats`, prestataire), 402);
    const offre = await appeler('PUT', '/admin/offers', admin, {
      code: 'pro', nom: 'Pro', prixFcfa: 5000, dureeJours: 30,
      droits: { medias: 20, catalogue: 100, etablissements: 10, statistiques: true, rendezVous: true, sponsorise: true },
    });
    ok(offre);
    const promo = { ficheId: ref.boul, categorieId: ref.boulangerie, debut: '2020-01-01', fin: '2099-01-01' };
    ok(await appeler('POST', '/admin/promotions', admin, promo), 402);
    ok(await appeler('POST', '/admin/subscriptions', admin, { ficheId: ref.boul, offreId: offre.corps.id }), 201);
    ok(await appeler('POST', '/admin/promotions', admin, promo), 201);
    const r = (await appeler('GET', `/search?categorieId=${ref.boulangerie}`)).corps;
    assert.equal(r.sponsorises[0].sponsorise, true);
    assert.equal(r.items[0].sponsorise, undefined);
    ok(await appeler('GET', `/listings/${ref.boul}/stats`, prestataire));
    ok(await appeler('GET', `/listings/${ref.boul}/stats`, client), 403);
  });
});

describe('organisations', () => {
  it('partage la gestion selon le droit du membre', async () => {
    const o = (await appeler('POST', '/organisations', prestataire, { nom: 'Groupe Diop' })).corps;
    ok(await appeler('PUT', `/organisations/${o.id}/members`, prestataire, { contact: 'autre.client@fila.example', droit: 'collaborateur' }));
    const f = await appeler('POST', '/listings', prestataire, {
      nom: 'Annexe Diop', categorieIds: [ref.boulangerie], zoneId: ref.plateau, repere: 'Angle', soumettre: false, organisationId: o.id,
    });
    ok(f, 201);
    assert.equal((await appeler('GET', '/me/listings', client2)).corps.length, 1);
    ok(await appeler('PUT', `/listings/${f.corps.id}`, client2,
      { nom: 'Pris', categorieIds: [ref.boulangerie], zoneId: ref.plateau, repere: 'x', soumettre: false }), 403);
    ok(await appeler('POST', `/listings/${f.corps.id}/content`, client2, { type: 'service', titre: 'Livraison' }), 201);
  });
});

describe('terrain, doublons et fusion', () => {
  it('signale un doublon et fusionne en gardant un lien stable', async () => {
    const fiche = { nom: 'Menuiserie Mame Diara', categorieIds: [ref.menuiserie], zoneId: ref.plateau, repere: 'Marché',
      contacts: [{ type: 'whatsapp', valeur: '+221 76 000 00 22', public: true }] };
    const c = await appeler('POST', '/collections', agent, { cleClient: 'appareil-9001', consentementDate: '2026-01-15', fiche });
    ok(c, 201);
    assert.equal(c.corps.doublonsPossibles[0].id, ref.menu);
    assert.ok((await appeler('GET', '/admin/duplicates', moderateur)).corps.length >= 1);
    ok(await appeler('POST', `/admin/listings/${ref.menu}/merge`, moderateur, { doublonId: c.corps.ficheId, motif: 'Même atelier' }));
    assert.equal((await appeler('GET', `/listings/${c.corps.ficheId}`)).corps.id, ref.menu);
  });

  it('réserve l’affectation des zones au superviseur', async () => {
    const agentId = (await appeler('GET', '/auth/me', agent)).corps.id;
    const mission = { agentId, zoneId: ref.plateau, titre: 'Recenser le marché' };
    ok(await appeler('POST', '/field/missions', agent, mission), 403);
    ok(await appeler('POST', '/field/missions', superviseur, mission), 201);
    assert.equal((await appeler('GET', '/field/missions', agent)).corps.length, 1);
    assert.equal((await appeler('GET', '/field/indicators', superviseur)).corps[0].collectes, 1);
  });
});

describe('paramètres, permissions, mentions légales et antivirus', () => {
  it('applique les paramètres du back-office', async () => {
    ok(await appeler('PUT', '/admin/settings/inconnu', superAdmin, { valeur: 1 }), 400);
    ok(await appeler('PUT', '/admin/settings/annuaire.masquer_apres_jours', admin, { valeur: 30 }), 403);
    ok(await appeler('PUT', '/admin/settings/annuaire.masquer_apres_jours', superAdmin, { valeur: 30 }));
    await m.db.query(`UPDATE fiches SET date_confirmation = now() - interval '60 days' WHERE id = $1`, [ref.menu]);
    assert.ok(!(await appeler('GET', '/search?parPage=50')).corps.items.some((f: { id: string }) => f.id === ref.menu));
    ok(await appeler('PUT', '/admin/settings/annuaire.masquer_apres_jours', superAdmin, { valeur: 0 }));
    ok(await appeler('PUT', '/admin/settings/moderation.avis_a_priori', superAdmin, { valeur: false }));
    assert.equal((await appeler('POST', '/reviews', client2, { ficheId: ref.menu, note: 5, commentaire: 'Bien' })).corps.statut, 'publie');
  });

  it('permet au super administrateur de retirer une permission', async () => {
    const id = (await appeler('GET', '/auth/me', moderateur)).corps.id;
    ok(await appeler('PATCH', `/admin/users/${id}`, superAdmin, { permissionsRetirees: ['moderer'] }));
    ok(await appeler('GET', '/admin/reports', moderateur), 403);
    ok(await appeler('PATCH', `/admin/users/${id}`, superAdmin, { permissionsRetirees: [] }));
    ok(await appeler('GET', '/admin/reports', moderateur));
  });

  it('chiffre un devis', async () => {
    const d = await appeler('POST', '/requests', client, { type: 'devis', ficheId: ref.boul, moyenContact: 'courriel', description: 'Gâteau', reponses: { quantite: '1' } });
    ok(await appeler('POST', `/requests/${d.corps.id}/actions`, prestataire, { action: 'proposer', montantFcfa: 15000 }));
    assert.equal((await appeler('GET', `/requests/${d.corps.id}`, client)).corps.montantFcfa, 15000);
  });

  it('sert les textes légaux et trace leur acceptation', async () => {
    for (const d of ['mentions-legales', 'confidentialite', 'cgu']) assert.ok((await appeler('GET', `/legal/${d}`)).corps.sections.length > 2);
    const r = await m.db.query(`SELECT cgu_version FROM utilisateurs WHERE contact = 'autre.client@fila.example'`);
    assert.ok(r.rows[0].cgu_version);
  });

  it('refuse un fichier infecté, et tout fichier si l’antivirus ne répond pas', async () => {
    const clam = createTcp((s) => {
      let n = Buffer.alloc(0);
      s.on('data', (d) => {
        n = Buffer.concat([n, d]);
        if (n.subarray(-4).equals(Buffer.alloc(4))) s.end(n.includes('VIRUS') ? 'stream: Eicar FOUND\0' : 'stream: OK\0');
      });
    });
    await new Promise<void>((pret) => clam.listen(0, '127.0.0.1', pret));
    const url = `/listings/${ref.boul}/media?usage=preuve&droitsConfirmes=1`;
    m.config.antivirus = { hote: '127.0.0.1', port: (clam.address() as { port: number }).port };
    assert.equal((await m.televerser(url, prestataire, 'a.pdf', Buffer.from('%PDF-1.4 sain'))).statut, 201);
    assert.equal((await m.televerser(url, prestataire, 'b.pdf', Buffer.from('%PDF-1.4 VIRUS'))).statut, 400);
    clam.close();
    assert.equal((await m.televerser(url, prestataire, 'c.pdf', Buffer.from('%PDF-1.4 sain'))).statut, 503);
    m.config.antivirus = undefined;
  });
});

describe('import et export', () => {
  const csv = 'nom;categorie;zone;repere;telephone\nTailleur Ba;Tailleurs;medina;Rue 3;+221 70 111 22 33\n=cmd;Tailleurs;Plateau;x;\nSans zone;Tailleurs;Nulle part;x;';
  async function importer(nom: string, contenu: Buffer) {
    return m.televerser('/admin/imports', admin, nom, contenu);
  }

  it('montre un aperçu, applique puis annule', async () => {
    const a = await importer('lot.csv', Buffer.from(csv));
    assert.equal(a.statut, 201, JSON.stringify(a.corps));
    assert.deepEqual([a.corps.total, a.corps.valides, a.corps.erreurs.length], [3, 2, 1]);
    assert.equal((await appeler('POST', `/admin/imports/${a.corps.id}/apply`, admin, {})).corps.creees, 2);
    const exporte = await appeler('GET', '/admin/export/listings.csv', admin);
    assert.ok(exporte.texte.includes("'=cmd"));
    assert.ok(!exporte.texte.includes('999 99 99'));
    assert.equal((await appeler('POST', `/admin/imports/${a.corps.id}/cancel`, admin)).corps.retirees, 2);
  });

  it('lit un classeur XLSX', async () => {
    const classeur = new ExcelJS.Workbook();
    classeur.addWorksheet('f').addRows([['nom', 'categorie', 'zone', 'repere'], ['Coiffure Awa', 'Salons de coiffure', 'Plateau', 'Coin']]);
    const a = await importer('lot.xlsx', Buffer.from(await classeur.xlsx.writeBuffer()));
    assert.equal(a.corps.valides, 1, JSON.stringify(a.corps));
  });

  it('produit les rapports', async () => {
    const r = await appeler('GET', '/admin/statistics', commercial);
    ok(r);
    assert.ok(r.corps.fichesParZone.length && r.corps.recherchesSansResultat.length);
    ok(await appeler('GET', '/admin/statistics.csv', admin));
    ok(await appeler('GET', '/admin/statistics', client), 403);
  });
});

describe('sécurité, données personnelles et tâches', () => {
  it('réserve les rôles sensibles et le journal au super administrateur', async () => {
    const compte = { nom: 'Nouveau', contact: 'mod2@fila.example', role: 'moderateur' };
    ok(await appeler('POST', '/admin/users', admin, compte), 403);
    ok(await appeler('POST', '/admin/users', superAdmin, compte), 201);
    ok(await appeler('GET', '/admin/audit', admin), 403);
    assert.ok((await appeler('GET', '/admin/audit', superAdmin)).corps.length > 0);
  });

  it('exige la double authentification quand elle est obligatoire', async () => {
    m.config.totpObligatoire = true;
    ok(await appeler('GET', '/admin/listings', admin), 403);
    const { secret } = (await appeler('POST', '/auth/totp/setup', admin)).corps;
    const code = () => new TOTP({ secret: Secret.fromBase32(secret) }).generate();
    ok(await appeler('POST', '/auth/totp/confirm', admin, { code: code() }));
    ok(await appeler('GET', '/admin/listings', admin));
    ok(await appeler('POST', '/auth/request-code', undefined, { contact: 'admin@fila.example' }));
    ok(await appeler('POST', '/auth/verify', undefined, { contact: 'admin@fila.example', code: m.dernierCode('admin@fila.example') }), 401);
    m.config.totpObligatoire = false;
  });

  it('envoie les notifications sans détail privé', async () => {
    m.messages.length = 0;
    assert.ok((await envoyerNotifications(m.contexte)) > 0);
    assert.ok(m.messages.every((x) => !x.corps.includes('Unité 7')));
    assert.ok((await appeler('GET', '/notifications', client)).corps.length > 0);
    await entretien(m.contexte);
  });

  it('alerte en cas d’erreurs répétées, une seule fois par heure', async () => {
    const alertes: string[] = [];
    const surveiller = creerSurveillance({ ...m.contexte, compteurs: new Map([['5xx', 12]]) }, (t) => alertes.push(t));
    await surveiller();
    await surveiller();
    assert.equal(alertes.length, 1);
  });

  it('exporte puis supprime un compte', async () => {
    const e = await appeler('GET', '/me/export', client);
    ok(e);
    assert.ok(e.corps.demandes.length > 0);
    ok(await appeler('DELETE', '/me', client));
    ok(await appeler('GET', '/auth/me', client), 401);
    const vues = (await appeler('GET', '/requests/received', livreur)).corps;
    assert.equal(vues[0].statut, 'annulee');
    const reste = await m.db.query(`SELECT contenu FROM demandes WHERE type = 'livraison'`);
    assert.deepEqual(reste.rows[0].contenu, { efface: true });
  });

  it('limite les demandes de code répétées', async () => {
    let dernier = 200;
    for (let i = 0; i < 11; i++) dernier = (await appeler('POST', '/auth/request-code', undefined, { contact: 'spam@fila.example' }, '9.9.9.9')).statut;
    assert.equal(dernier, 429);
  });

  it('publie un contrat OpenAPI', async () => {
    const r = await appeler('GET', '/docs/json');
    assert.ok(Object.keys(r.corps.paths).length > 90, String(Object.keys(r.corps.paths).length));
  });
});
