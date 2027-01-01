import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { creerDemande, getFiche, joindre } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import ChoixCreneau from '../components/ChoixCreneau';
import ChoixZone from '../components/ChoixZone';
import Etat from '../components/Etat';
import Message, { Retour } from '../components/Message';
import { aujourdhui, nouvelleCle } from '../lib/format';
import { useReferentiels } from '../lib/referentiels';
import { useAction, useCharge } from '../lib/requetes';
import type { Fiche, TypeDemande } from '../types';

const TITRES: Record<TypeDemande, string> = { devis: 'Demander un devis', rendez_vous: 'Prendre rendez-vous', livraison: 'Demander une livraison' };

export default function NouvelleDemande() {
  const { ficheId = '', type = '' } = useParams();
  const charge = useCharge(() => getFiche(ficheId), [ficheId]);
  if (!(type in TITRES)) return <Message>Ce type de demande n’existe pas.</Message>;
  return (
    <section>
      <h1>{TITRES[type as TypeDemande]}</h1>
      <Etat charge={charge}>
        {(f) => (
          <>
            <p>À <Link to={`/fiche/${f.id}`}>{f.nom}</Link></p>
            <Formulaire key={type} fiche={f} type={type as TypeDemande} />
          </>
        )}
      </Etat>
    </section>
  );
}

function Formulaire({ fiche, type }: { fiche: Fiche; type: TypeDemande }) {
  const { user } = useAuth();
  const { categories } = useReferentiels();
  const navigate = useNavigate();
  const action = useAction();
  // Même clé si l'envoi est relancé après une coupure : pas de demande en double.
  const [cleClient] = useState(nouvelleCle);
  const [debut, setDebut] = useState('');
  const [zones, setZones] = useState({ collecte: '', destination: '' });
  const [fichiers, setFichiers] = useState<File[]>([]);
  const champs = type === 'devis' ? categories.filter((c) => fiche.categorieIds.includes(c.id)).flatMap((c) => c.champsDevis) : [];

  const soumettre = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const t = (cle: string) => String(f.get(cle) ?? '').trim();
    const o = (cle: string) => t(cle) || undefined;
    const erreur = (texte: string) => action.setInfo({ type: 'erreur', texte });
    if (!t('moyenContact')) return erreur('Indiquez comment vous joindre.');

    let contenu: Record<string, unknown>;
    if (type === 'devis') {
      if (!t('description')) return erreur('Décrivez votre besoin.');
      const manquant = champs.find((c) => c.obligatoire && !t(`champ-${c.cle}`));
      if (manquant) return erreur(`Champ obligatoire : ${manquant.libelle}.`);
      contenu = {
        description: t('description'), dateSouhaitee: o('dateSouhaitee'),
        reponses: Object.fromEntries(champs.map((c) => [c.cle, t(`champ-${c.cle}`)] as const).filter(([, v]) => v)),
      };
    } else if (type === 'rendez_vous') {
      if (!debut) return erreur('Choisissez un créneau.');
      contenu = { debut, message: o('message') };
    } else {
      if (!t('collecteAdresse') || !t('destinationAdresse')) return erreur('Indiquez les adresses de collecte et de livraison.');
      if (!t('colisType')) return erreur('Décrivez le colis.');
      if (!!t('destNom') !== !!t('destTelephone')) return erreur('Donnez le nom et le téléphone du destinataire.');
      contenu = {
        collecte: { adresse: t('collecteAdresse'), zoneId: zones.collecte || undefined, repere: o('collecteRepere') },
        destination: { adresse: t('destinationAdresse'), zoneId: zones.destination || undefined, repere: o('destinationRepere') },
        destinataire: t('destNom') ? { nom: t('destNom'), telephone: t('destTelephone') } : undefined,
        colis: { type: t('colisType'), dimensions: o('dimensions'), poidsKg: Number(t('poidsKg')) || undefined },
        creneau: o('creneau'), instructions: o('instructions'),
      };
    }
    void action.lancer(async () => {
      const d = await creerDemande({ ...contenu, type, ficheId: fiche.id, cleClient, moyenContact: t('moyenContact') });
      // La demande est partie : une pièce refusée ne doit pas la faire croire perdue.
      const refusees = (await Promise.allSettled(fichiers.map((x) => joindre(d.id, x)))).filter((r) => r.status === 'rejected').length;
      return { ...d, refusees };
    }, undefined, (d) => navigate(`/demandes/${d.id}`, {
      replace: true, state: { message: d.refusees ? `Demande envoyée, mais ${d.refusees} pièce(s) jointe(s) refusée(s).` : 'Demande envoyée.' },
    }));
  };

  const lieu = (prefixe: 'collecte' | 'destination', titre: string) => (
    <fieldset>
      <legend>{titre}</legend>
      <label>Adresse *<input name={`${prefixe}Adresse`} maxLength={200} /></label>
      <label>Zone<ChoixZone valeur={zones[prefixe]} onChange={(id) => setZones({ ...zones, [prefixe]: id })} /></label>
      <label>Repère<input name={`${prefixe}Repere`} maxLength={200} /></label>
    </fieldset>
  );

  return (
    <form className="formulaire" onSubmit={soumettre} noValidate>
      {type === 'devis' && (
        <fieldset>
          <legend>Votre besoin</legend>
          <label>Description *<textarea name="description" rows={4} maxLength={2000} /></label>
          <label>Date souhaitée<input type="date" name="dateSouhaitee" min={aujourdhui()} /></label>
          {champs.map((c) => <label key={c.cle}>{c.libelle}{c.obligatoire && ' *'}<input name={`champ-${c.cle}`} maxLength={500} /></label>)}
        </fieldset>
      )}
      {type === 'rendez_vous' && (
        <fieldset>
          <legend>Créneau</legend>
          <ChoixCreneau ficheId={fiche.id} valeur={debut} onChange={setDebut} />
          <label>Message<textarea name="message" rows={3} maxLength={500} /></label>
        </fieldset>
      )}
      {type === 'livraison' && (
        <>
          {lieu('collecte', 'Où prendre le colis')}
          {lieu('destination', 'Où le livrer')}
          <fieldset>
            <legend>Colis</legend>
            <label>Nature du colis *<input name="colisType" maxLength={60} placeholder="Ex. carton, documents, repas" /></label>
            <div className="grille-champs">
              <label>Poids (kg)<input name="poidsKg" type="number" min={0} step="0.1" inputMode="decimal" /></label>
              <label>Dimensions<input name="dimensions" maxLength={100} /></label>
            </div>
            <label>Moment souhaité<input name="creneau" maxLength={120} placeholder="Ex. demain matin" /></label>
            <label>Instructions<textarea name="instructions" rows={2} maxLength={500} /></label>
          </fieldset>
          <fieldset>
            <legend>Destinataire</legend>
            <div className="grille-champs">
              <label>Nom<input name="destNom" maxLength={120} /></label>
              <label>Téléphone<input name="destTelephone" type="tel" maxLength={20} /></label>
            </div>
          </fieldset>
        </>
      )}
      <fieldset>
        <legend>Vous joindre</legend>
        <label>Téléphone ou courriel *<input name="moyenContact" maxLength={200} defaultValue={user?.contact} /></label>
        <label>Photos ou PDF (trois au plus)
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => {
            const choisis = [...(e.target.files ?? [])];
            setFichiers(choisis.slice(0, 3));
            action.setInfo(choisis.length > 3 ? { type: 'info', texte: 'Seuls les trois premiers fichiers seront envoyés.' } : null);
          }} />
        </label>
        <p className="petit">Ces informations ne sont visibles que de vous et du professionnel.</p>
      </fieldset>
      <Retour info={action.info} />
      <button className="btn-principal" disabled={action.occupe}>{action.occupe ? 'Envoi…' : 'Envoyer la demande'}</button>
    </form>
  );
}
