import { useState, type FormEvent } from 'react';
import {
  activerOffre, annoncer, creerProspect, enregistrerOffre, listerPaiements, listerProspects, majProspect, mettreEnAvant, type ProspectSaisi,
  type StatutProspect,
} from '../../api/admin';
import { listerOffres } from '../../api/client';
import ChoixFiche, { type FicheChoisie } from '../../components/ChoixFiche';
import ChoixZone from '../../components/ChoixZone';
import Etat from '../../components/Etat';
import Message, { Retour } from '../../components/Message';
import { libelleRole, TOUS_ROLES } from '../../lib/droits';
import { aujourdhui, dateFr, fcfa } from '../../lib/format';
import { useReferentiels } from '../../lib/referentiels';
import { useAction, useCharge } from '../../lib/requetes';
import type { Offre, Role } from '../../types';

const NOUVELLE: Omit<Offre, 'id'> = {
  code: '', nom: '', prixFcfa: 0, dureeJours: 30, actif: true,
  droits: { medias: 10, catalogue: 20, etablissements: 1, statistiques: true, rendezVous: true, sponsorise: false },
};
const PAIEMENTS: Record<string, string> = { en_attente: 'En attente', paye: 'Payé', echoue: 'Échoué', annule: 'Annulé', expire: 'Expiré' };

export function Abonnements() {
  const offres = useCharge(listerOffres, []);
  const [edition, setEdition] = useState<Omit<Offre, 'id'> | null>(null);
  const [page, setPage] = useState(1);
  const paiements = useCharge(() => listerPaiements(page), [page]);
  return (
    <>
      <Etat charge={offres}>
        {(l) => (
          <>
            <div className="offres">
              {l.map((o) => (
                <article key={o.id} className="element">
                  <strong>{o.nom}</strong> <span className="badge">{o.code}</span>
                  <p className="prix">{o.prixFcfa ? fcfa(o.prixFcfa) : 'Gratuit'}</p>
                  <p className="petit">{o.dureeJours} jours, {o.droits.medias} médias, {o.droits.catalogue} éléments</p>
                  <button type="button" className="btn-secondaire" onClick={() => setEdition(o)}>Modifier</button>
                </article>
              ))}
            </div>
            {edition ? <FormOffre key={edition.code} initiale={edition} existante={l.some((o) => o.code === edition.code)} fermer={(maj) => { setEdition(null); if (maj) offres.recharger(); }} />
              : <button type="button" className="btn-principal" onClick={() => setEdition(NOUVELLE)}>Nouvelle offre</button>}
            <p className="petit">Une offre désactivée disparaît de cette liste. Pour la réactiver, recréez-la avec le même code.</p>
            <Activer offres={l} />
          </>
        )}
      </Etat>
      <MiseEnAvant />
      <h3>Paiements en ligne</h3>
      <Etat charge={paiements}>
        {(l) => (
          <>
            {!l.length ? <Message>Aucun paiement.</Message> : (
              <div className="defile">
                <table className="tableau">
                  <thead><tr><th>Date</th><th>Fiche</th><th>Offre</th><th>Montant</th><th>Statut</th><th>Référence</th></tr></thead>
                  <tbody>{l.map((p) => (
                    <tr key={p.reference}>
                      <td>{dateFr(p.creeLe)}</td><td>{p.ficheNom}</td><td>{p.offre}</td><td>{fcfa(p.montantFcfa)}</td>
                      <td>{PAIEMENTS[p.statut] ?? p.statut}{p.sandbox && ' (essai)'}{p.anomalie && <span className="badge badge-alerte">{p.anomalie}</span>}</td><td>{p.reference}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {(page > 1 || l.length === 20) && (
              <div className="pagination">
                <button type="button" className="btn-secondaire" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédents</button>
                <button type="button" className="btn-secondaire" disabled={l.length < 20} onClick={() => setPage(page + 1)}>Suivants</button>
              </div>
            )}
          </>
        )}
      </Etat>
    </>
  );
}

function FormOffre({ initiale, existante, fermer }: { initiale: Omit<Offre, 'id'>; existante: boolean; fermer: (maj: boolean) => void }) {
  const [o, setO] = useState(initiale);
  const action = useAction();
  const gratuite = o.code === 'gratuit';
  const droit = <K extends keyof Offre['droits']>(k: K, v: Offre['droits'][K]) => setO({ ...o, droits: { ...o.droits, [k]: v } });
  const enregistrer = (e: FormEvent) => {
    e.preventDefault();
    const { code, nom, prixFcfa, dureeJours, droits, actif } = o;
    void action.lancer(() => enregistrerOffre({ code, nom: nom.trim(), prixFcfa, dureeJours, droits, actif }), undefined, () => fermer(true));
  };
  return (
    <form className="carte formulaire" onSubmit={enregistrer}>
      <h3>{existante ? 'Modifier l’offre' : 'Nouvelle offre'}</h3>
      <div className="grille-champs">
        <label>Code<input required pattern="[a-z0-9_\-]{2,40}" title="Minuscules, chiffres et tirets" disabled={existante} value={o.code} onChange={(e) => setO({ ...o, code: e.target.value })} /></label>
        <label>Nom<input required maxLength={120} value={o.nom} onChange={(e) => setO({ ...o, nom: e.target.value })} /></label>
        <label>Prix (FCFA)<input type="number" required min={0} disabled={gratuite} value={o.prixFcfa} onChange={(e) => setO({ ...o, prixFcfa: Number(e.target.value) })} /></label>
        <label>Durée (jours)<input type="number" required min={1} max={3660} value={o.dureeJours} onChange={(e) => setO({ ...o, dureeJours: Number(e.target.value) })} /></label>
        <label>Photos et vidéos<input type="number" required min={0} max={100} value={o.droits.medias} onChange={(e) => droit('medias', Number(e.target.value))} /></label>
        <label>Éléments au catalogue<input type="number" required min={0} max={1000} value={o.droits.catalogue} onChange={(e) => droit('catalogue', Number(e.target.value))} /></label>
        <label>Établissements<input type="number" required min={1} max={1000} value={o.droits.etablissements} onChange={(e) => droit('etablissements', Number(e.target.value))} /></label>
      </div>
      <label className="case"><input type="checkbox" checked={o.droits.rendezVous} onChange={(e) => droit('rendezVous', e.target.checked)} />Rendez-vous en ligne</label>
      <label className="case"><input type="checkbox" checked={o.droits.statistiques} onChange={(e) => droit('statistiques', e.target.checked)} />Statistiques</label>
      <label className="case"><input type="checkbox" checked={o.droits.sponsorise} onChange={(e) => droit('sponsorise', e.target.checked)} />Mise en avant possible</label>
      <label className="case"><input type="checkbox" disabled={gratuite} checked={o.actif} onChange={(e) => setO({ ...o, actif: e.target.checked })} />Proposée aux professionnels</label>
      <Retour info={action.info} />
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" onClick={() => fermer(false)}>Annuler</button>
        <button className="btn-principal" disabled={action.occupe}>Enregistrer</button>
      </div>
    </form>
  );
}

function Activer({ offres }: { offres: Offre[] }) {
  const [fiche, setFiche] = useState<FicheChoisie | null>(null);
  const [offreId, setOffre] = useState('');
  const action = useAction();
  return (
    <div className="carte">
      <h3>Activer une offre réglée hors ligne</h3>
      <p className="petit">Même offre : la durée s’ajoute. Autre offre : elle remplace l’actuelle.</p>
      <ChoixFiche valeur={fiche} onChange={setFiche} />
      <label>Offre
        <select value={offreId} onChange={(e) => setOffre(e.target.value)}>
          <option value="">Choisir une offre</option>
          {offres.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
        </select>
      </label>
      <button type="button" className="btn-secondaire" disabled={action.occupe || !fiche || !offreId}
        onClick={() => fiche && action.lancer(() => activerOffre(fiche.id, offreId), undefined, (a) => action.setInfo({ type: 'succes', texte: `Offre active jusqu’au ${dateFr(a.fin)}.` }))}>Activer</button>
      <Retour info={action.info} />
    </div>
  );
}

function MiseEnAvant() {
  const { categories } = useReferentiels();
  const [fiche, setFiche] = useState<FicheChoisie | null>(null);
  const [p, setP] = useState({ zoneId: '', categorieId: '', debut: aujourdhui(), fin: '' });
  const action = useAction();
  const creer = (e: FormEvent) => {
    e.preventDefault();
    if (!fiche) return action.setInfo({ type: 'erreur', texte: 'Choisissez une fiche.' });
    if (!p.zoneId && !p.categorieId) return action.setInfo({ type: 'erreur', texte: 'Choisissez une zone ou une catégorie.' });
    if (!p.debut || !p.fin || p.fin < p.debut) return action.setInfo({ type: 'erreur', texte: 'Vérifiez les dates.' });
    void action.lancer(() => mettreEnAvant({ ficheId: fiche.id, zoneId: p.zoneId || undefined, categorieId: p.categorieId || undefined, debut: p.debut, fin: p.fin }), 'Mise en avant enregistrée.');
  };
  return (
    <form className="carte formulaire" onSubmit={creer}>
      <h3>Mettre une fiche en avant</h3>
      <p className="petit">L’offre de la fiche doit le permettre. Le résultat est signalé « Sponsorisé ».</p>
      <ChoixFiche valeur={fiche} onChange={setFiche} />
      <div className="grille-champs">
        <label>Zone<ChoixZone vide="Toutes" valeur={p.zoneId} onChange={(zoneId) => setP({ ...p, zoneId })} /></label>
        <label>Catégorie
          <select value={p.categorieId} onChange={(e) => setP({ ...p, categorieId: e.target.value })}>
            <option value="">Toutes</option>
            {categories.filter((c) => c.actif).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </label>
        <label>Du<input type="date" value={p.debut} onChange={(e) => setP({ ...p, debut: e.target.value })} /></label>
        <label>Au<input type="date" value={p.fin} onChange={(e) => setP({ ...p, fin: e.target.value })} /></label>
      </div>
      <Retour info={action.info} />
      <button className="btn-secondaire" disabled={action.occupe}>Mettre en avant</button>
    </form>
  );
}

export function Annonces() {
  const action = useAction();
  const [a, setA] = useState({ titre: '', corps: '', role: '' });
  const [pret, setPret] = useState(false);
  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (!pret) return setPret(true);
    void action.lancer(() => annoncer({ titre: a.titre.trim(), corps: a.corps.trim(), role: (a.role || undefined) as Role | undefined }), undefined, (r) => {
      setPret(false);
      setA({ titre: '', corps: '', role: '' });
      action.setInfo({ type: 'succes', texte: `Annonce envoyée à ${r.destinataires} compte(s).` });
    });
  };
  return (
    <form className="carte formulaire" onSubmit={envoyer}>
      <p>Seuls les comptes qui ont accepté les offres et nouveautés reçoivent ce message.</p>
      <label>Titre<input required maxLength={120} disabled={pret} value={a.titre} onChange={(e) => setA({ ...a, titre: e.target.value })} /></label>
      <label>Message<textarea required rows={3} maxLength={500} disabled={pret} value={a.corps} onChange={(e) => setA({ ...a, corps: e.target.value })} /></label>
      <label>Destinataires
        <select disabled={pret} value={a.role} onChange={(e) => setA({ ...a, role: e.target.value })}>
          <option value="">Tous les rôles</option>
          {TOUS_ROLES.map((r) => <option key={r} value={r}>{libelleRole[r]}</option>)}
        </select>
      </label>
      {pret && <Message>Une annonce envoyée ne peut pas être reprise. Relisez-la, puis confirmez.</Message>}
      <Retour info={action.info} />
      <div className="actions-formulaire">
        {pret && <button type="button" className="btn-secondaire" onClick={() => setPret(false)}>Modifier</button>}
        <button className="btn-principal" disabled={action.occupe}>{pret ? 'Confirmer l’envoi' : 'Relire et envoyer'}</button>
      </div>
    </form>
  );
}

const PROSPECTS: Record<StatutProspect, string> = { nouveau: 'Nouveau', contacte: 'Contacté', interesse: 'Intéressé', converti: 'Converti', perdu: 'Perdu' };
const PROSPECT_VIDE: ProspectSaisi = { nom: '', contact: '', statut: 'nouveau', notes: '' };

export function Prospects() {
  const charge = useCharge(listerProspects, []);
  const [edition, setEdition] = useState<string | null>(null);
  const fermer = () => { setEdition(null); charge.recharger(); };
  return (
    <>
      {edition === 'nouveau' ? <FormProspect initial={PROSPECT_VIDE} fermer={fermer} /> : <button type="button" className="btn-principal" onClick={() => setEdition('nouveau')}>Nouveau prospect</button>}
      <Etat charge={charge}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((p) => (
              <li key={p.id} className="element">
                {edition === p.id ? <FormProspect id={p.id} initial={{ nom: p.nom, contact: p.contact, statut: p.statut, notes: p.notes, ficheId: p.ficheId ?? undefined }} fermer={fermer} /> : (
                  <>
                    <strong>{p.nom}</strong>, {p.contact}
                    <p className="badges"><span className={p.statut === 'converti' ? 'badge badge-ok' : 'badge'}>{PROSPECTS[p.statut]}</span></p>
                    {p.notes && <p>{p.notes}</p>}
                    <p className="petit">Mis à jour le {dateFr(p.majLe)}</p>
                    <button type="button" className="btn-secondaire" onClick={() => setEdition(p.id)}>Modifier</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : <Message>Aucun prospect.</Message>)}
      </Etat>
    </>
  );
}
function FormProspect({ id, initial, fermer }: { id?: string; initial: ProspectSaisi; fermer: () => void }) {
  const [p, setP] = useState(initial);
  const action = useAction();
  return (
    <form className="formulaire" onSubmit={(e) => { e.preventDefault(); void action.lancer(() => (id ? majProspect(id, p) : creerProspect(p)), undefined, fermer); }}>
      <div className="grille-champs">
        <label>Nom<input required maxLength={120} value={p.nom} onChange={(e) => setP({ ...p, nom: e.target.value })} /></label>
        <label>Contact<input required maxLength={200} value={p.contact} onChange={(e) => setP({ ...p, contact: e.target.value })} /></label>
        <label>Statut<select value={p.statut} onChange={(e) => setP({ ...p, statut: e.target.value as StatutProspect })}>{Object.entries(PROSPECTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <label>Notes<textarea rows={3} maxLength={2000} value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} /></label>
      <Retour info={action.info} />
      <div className="actions-formulaire">
        <button type="button" className="btn-secondaire" onClick={fermer}>Annuler</button>
        <button className="btn-principal" disabled={action.occupe}>Enregistrer</button>
      </div>
    </form>
  );
}
