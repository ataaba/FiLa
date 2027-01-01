import { type FormEvent } from 'react';
import { ajouterContenu, contenusFiche, supprimerContenu } from '../../api/client';
import Confirmer from '../../components/Confirmer';
import Etat from '../../components/Etat';
import Message, { Retour } from '../../components/Message';
import { dateFr, fcfa, libelleContenu, libelleModeration } from '../../lib/format';
import { useAction, useCharge } from '../../lib/requetes';
import type { TypeContenu } from '../../types';
import { Recours } from './Gestion';

export default function Catalogue({ ficheId }: { ficheId: string }) {
  const charge = useCharge(() => contenusFiche(ficheId), [ficheId]);
  const action = useAction();
  const ajouter = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const t = (k: string) => String(f.get(k) ?? '').trim();
    const type = t('type') as TypeContenu;
    const erreur = (texte: string) => action.setInfo({ type: 'erreur', texte });
    if (!t('titre')) return erreur('Donnez un titre.');
    if ((type === 'actualite' || type === 'promotion') && !t('fin')) return erreur('Une actualité ou une promotion a une date de fin.');
    if (t('debut') && t('fin') && t('fin') < t('debut')) return erreur('La date de fin précède le début.');
    void action.lancer(() => ajouterContenu(ficheId, {
      type, titre: t('titre'), description: t('description'), prixFcfa: t('prix') ? Math.round(Number(t('prix'))) : undefined,
      debut: t('debut') || undefined, fin: t('fin') || undefined,
    }), 'Ajouté. Il sera visible après relecture.', () => { form.reset(); charge.recharger(); });
  };
  return (
    <>
      <Etat charge={charge}>
        {(l) => (
          <>
            {!l.length && <Message>Présentez ici vos services, produits, réalisations et promotions.</Message>}
            <ul className="espace-liste">
              {l.map((k) => (
                <li key={k.id} className="element">
                  <strong>{k.titre}</strong>{k.prixFcfa !== null && `, ${fcfa(k.prixFcfa)}`}
                  <p className="badges">
                    <span className="badge">{libelleContenu[k.type]}</span>
                    {k.statut && <span className={k.statut === 'publie' ? 'badge badge-ok' : k.statut === 'refuse' ? 'badge badge-alerte' : 'badge badge-or'}>{libelleModeration[k.statut]}</span>}
                  </p>
                  {k.description && <p>{k.description}</p>}
                  {k.fin && <p className="petit">Jusqu’au {dateFr(k.fin)}</p>}
                  {k.statut === 'refuse' && <>{k.motif && <p className="petit">Motif : {k.motif}</p>}<Recours type="contenu" id={k.id} /></>}
                  <Confirmer libelle="Supprimer" question={`Supprimer « ${k.titre} » ?`} disabled={action.occupe}
                    onConfirmer={() => action.lancer(() => supprimerContenu(k.id), 'Supprimé.', charge.recharger)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Etat>
      <form className="carte formulaire" onSubmit={ajouter} noValidate>
        <h2>Ajouter</h2>
        <div className="grille-champs">
          <label>Type<select name="type">{Object.entries(libelleContenu).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Titre *<input name="titre" maxLength={120} /></label>
          <label>Prix (FCFA)<input name="prix" type="number" min={0} inputMode="numeric" /></label>
          <label>Du<input name="debut" type="date" /></label>
          <label>Au<input name="fin" type="date" /></label>
        </div>
        <label>Description<textarea name="description" rows={3} maxLength={1000} /></label>
        <Retour info={action.info} />
        <button className="btn-principal" disabled={action.occupe}>Ajouter</button>
      </form>
    </>
  );
}
