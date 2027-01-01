import { useState, type FormEvent } from 'react';
import { confirmerContact, creerCompte, donnerCodeAcces, listerComptes, majCompte, type CompteAdmin } from '../../api/admin';
import { useAuth } from '../../auth/AuthContext';
import { ChoixZones } from '../../components/ChoixZone';
import Confirmer from '../../components/Confirmer';
import Etat from '../../components/Etat';
import Message, { Retour } from '../../components/Message';
import { libellePermission, libelleRole, peut, PERMISSIONS, ROLES_SENSIBLES, TOUS_ROLES, type Permission } from '../../lib/droits';
import { normaliserContact } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';
import type { Role } from '../../types';

export default function Comptes() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const charge = useCharge(() => listerComptes(q, page), [q, page]);
  return (
    <>
      <form className="recherche" role="search" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(String(new FormData(e.currentTarget).get('q') ?? '').trim()); }}>
        <input name="q" type="search" maxLength={100} aria-label="Nom ou contact" placeholder="Nom, téléphone ou courriel" />
        <button className="btn-principal">Chercher</button>
      </form>
      <Etat charge={charge}>
        {(l) => (
          <>
            {!l.length && <Message>Aucun compte trouvé.</Message>}
            <ul className="espace-liste">
              {l.map((c) => (
                <li key={c.id} className="element">
                  <button type="button" className="lien-bouton" aria-expanded={ouvert === c.id} onClick={() => setOuvert(ouvert === c.id ? null : c.id)}>{c.nom}</button>, {c.contact}
                  <p className="badges">
                    <span className="badge badge-info">{libelleRole[c.role]}</span>
                    {!c.contactConfirme && <span className="badge badge-or">À confirmer</span>}
                    {c.statut === 'suspendu' && <span className="badge badge-alerte">Suspendu</span>}
                    {c.totpActif && <span className="badge">Double authentification</span>}
                  </p>
                  {ouvert === c.id && <Detail c={c} recharger={charge.recharger} />}
                </li>
              ))}
            </ul>
            {(page > 1 || l.length === 20) && (
              <div className="pagination">
                <button type="button" className="btn-secondaire" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédents</button>
                <button type="button" className="btn-secondaire" disabled={l.length < 20} onClick={() => setPage(page + 1)}>Suivants</button>
              </div>
            )}
          </>
        )}
      </Etat>
      <Nouveau recharger={charge.recharger} />
    </>
  );
}

function rolesPermis(moi: Role | undefined, garder?: Role) {
  return TOUS_ROLES.filter((r) => moi === 'super_admin' || !ROLES_SENSIBLES.includes(r) || r === garder);
}

function Detail({ c, recharger }: { c: CompteAdmin; recharger: () => void }) {
  const { user } = useAuth();
  const action = useAction();
  const [code, setCode] = useState('');
  const [acces, setAcces] = useState<{ code: string; lienWhatsapp: string | null; contact: string } | null>(null);
  const [zones, setZones] = useState(c.zonesIds);
  const [role, setRole] = useState(c.role);
  if (c.id === user?.id) return <Message>C’est votre compte. Une autre personne habilitée doit modifier vos accès.</Message>;
  if (ROLES_SENSIBLES.includes(c.role) && user?.role !== 'super_admin') return <Message>Ce compte se gère avec un super administrateur.</Message>;
  const permissions = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => peut(c.role, p));

  return (
    <>
      {!c.contactConfirme && (
        <div className="consentement element">
          <h3>Confirmer le contact</h3>
          <p>Vérifiez que le message vient bien de {c.contact}, puis saisissez le code reçu.</p>
          <div className="ligne-ajout">
            <input aria-label="Code reçu" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            <button type="button" className="btn-principal" disabled={action.occupe || code.length !== 6} onClick={() => action.lancer(() => confirmerContact(c.id, code), 'Compte confirmé.', recharger)}>Confirmer</button>
          </div>
        </div>
      )}
      <h3>Accès</h3>
      <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => donnerCodeAcces(c.id), undefined, setAcces)}>Créer un code d’accès</button>
      {acces && (
        <Message>
          Code pour {acces.contact}, valable 24 heures : <strong className="code-secret">{acces.code}</strong>. Ne le donnez qu’à ce contact.
          {acces.lienWhatsapp && <> <a href={acces.lienWhatsapp} target="_blank" rel="noopener noreferrer">Envoyer par WhatsApp</a></>}
        </Message>
      )}
      <div className="ligne-ajout">
        <select aria-label="Rôle" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {rolesPermis(user?.role, c.role).map((r) => <option key={r} value={r}>{libelleRole[r]}</option>)}
        </select>
        <button type="button" className="btn-secondaire" disabled={action.occupe || role === c.role} onClick={() => action.lancer(() => majCompte(c.id, { role }), 'Rôle modifié. La personne doit se reconnecter.', recharger)}>Changer le rôle</button>
      </div>
      {permissions.length > 0 && (
        <fieldset>
          <legend>Permissions</legend>
          {permissions.map((p) => (
            <label key={p} className="case">
              <input type="checkbox" disabled={action.occupe} checked={!c.permissionsRetirees.includes(p)} onChange={(e) => action.lancer(() => majCompte(c.id, {
                permissionsRetirees: e.target.checked ? c.permissionsRetirees.filter((x) => x !== p) : [...c.permissionsRetirees, p],
              }), 'Permissions modifiées.', recharger)} />{libellePermission[p]}
            </label>
          ))}
        </fieldset>
      )}
      {c.role === 'agent' && (
        <>
          <ChoixZones libelle="Zones de recensement" valeurs={zones} onChange={setZones} />
          <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => majCompte(c.id, { zonesIds: zones }), 'Zones enregistrées.', recharger)}>Enregistrer les zones</button>
        </>
      )}
      <div className="actions-formulaire">
        {c.totpActif && <Confirmer libelle="Réinitialiser la double authentification" question="La personne pourra se connecter sans son application. Vérifiez d’abord son identité." disabled={action.occupe}
          onConfirmer={() => action.lancer(() => majCompte(c.id, { reinitialiserTotp: true }), 'Double authentification réinitialisée.', recharger)} />}
        {c.statut === 'actif'
          ? <Confirmer libelle="Suspendre le compte" question={`${c.nom} sera déconnecté et ne pourra plus se connecter.`} disabled={action.occupe}
            onConfirmer={() => action.lancer(() => majCompte(c.id, { statut: 'suspendu' }), 'Compte suspendu.', recharger)} />
          : <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => action.lancer(() => majCompte(c.id, { statut: 'actif' }), 'Compte réactivé.', recharger)}>Réactiver le compte</button>}
      </div>
      <Retour info={action.info} />
    </>
  );
}

function Nouveau({ recharger }: { recharger: () => void }) {
  const { user } = useAuth();
  const action = useAction();
  const creer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    void action.lancer(() => creerCompte({ nom: String(f.get('nom')).trim(), contact: normaliserContact(String(f.get('contact'))), role: f.get('role') as Role }),
      'Compte créé. Ouvrez-le pour créer un code d’accès.', () => { form.reset(); recharger(); });
  };
  return (
    <form className="carte formulaire" onSubmit={creer}>
      <h2>Créer un compte</h2>
      <div className="grille-champs">
        <label>Nom<input name="nom" required maxLength={120} /></label>
        <label>Téléphone ou courriel<input name="contact" required minLength={5} autoCapitalize="none" /></label>
        <label>Rôle<select name="role">{rolesPermis(user?.role).map((r) => <option key={r} value={r}>{libelleRole[r]}</option>)}</select></label>
      </div>
      <Retour info={action.info} />
      <button className="btn-secondaire" disabled={action.occupe}>Créer</button>
    </form>
  );
}
