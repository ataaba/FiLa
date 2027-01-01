import { useAuth } from '../../auth/AuthContext';
import Onglets, { useOnglet, type Onglet } from '../../components/Onglets';
import type { Permission } from '../../lib/droits';
import { Abonnements, Annonces, Prospects } from './Commercial';
import Comptes from './Comptes';
import { Contenus, Recours, Signalements } from './Moderation';
import { Echanges, Journal, Messages, Parametres, Statistiques } from './Pilotage';
import { Categories, Zones } from './Referentiels';
import Terrain from './Terrain';
import { Doublons, Fiches, Revendications } from './Validation';

const SECTIONS = [
  { id: 'fiches', libelle: 'Fiches', droit: 'validerFiches', page: Fiches },
  { id: 'revendications', libelle: 'Revendications', droit: 'validerFiches', page: Revendications },
  { id: 'doublons', libelle: 'Doublons', droit: 'validerFiches', page: Doublons },
  { id: 'signalements', libelle: 'Signalements', droit: 'moderer', page: Signalements },
  { id: 'moderation', libelle: 'Avis et contenus', droit: 'moderer', page: Contenus },
  { id: 'recours', libelle: 'Recours', droit: 'moderer', page: Recours },
  { id: 'comptes', libelle: 'Comptes', droit: 'comptes', page: Comptes },
  { id: 'terrain', libelle: 'Terrain', droit: 'superviserTerrain', page: Terrain },
  { id: 'prospects', libelle: 'Prospects', droit: 'prospecter', page: Prospects },
  { id: 'offres', libelle: 'Offres', droit: 'offres', page: Abonnements },
  { id: 'annonces', libelle: 'Annonces', droit: 'offres', page: Annonces },
  { id: 'statistiques', libelle: 'Statistiques', droit: 'rapports', page: Statistiques },
  { id: 'categories', libelle: 'Catégories', droit: 'referentiels', page: Categories },
  { id: 'zones', libelle: 'Zones', droit: 'referentiels', page: Zones },
  { id: 'echanges', libelle: 'Import et export', droit: 'echanges', page: Echanges },
  { id: 'messages', libelle: 'Messages', droit: 'referentiels', page: Messages },
  { id: 'parametres', libelle: 'Paramètres', droit: 'parametres', page: Parametres },
  { id: 'journal', libelle: 'Journal', droit: 'journal', page: Journal },
] as const satisfies readonly { id: string; libelle: string; droit: Permission; page: () => React.ReactNode }[];
type Id = (typeof SECTIONS)[number]['id'];

export default function Admin() {
  const { peut } = useAuth();
  const visibles = SECTIONS.filter((s) => peut(s.droit));
  const [actif, choisir] = useOnglet<Id>(visibles as unknown as Onglet<Id>[]);
  const section = visibles.find((s) => s.id === actif);
  if (!section) return null;
  const Page = section.page;
  return (
    <section>
      <h1>Gestion</h1>
      <Onglets libelle="Sections de gestion" onglets={visibles as unknown as Onglet<Id>[]} actif={section.id} onChange={choisir} />
      <h2>{section.libelle}</h2>
      <Page key={section.id} />
    </section>
  );
}
