import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import RequireRole from './components/RequireRole';
import { BACK_OFFICE } from './lib/droits';
import Annuaire from './pages/Annuaire';
import Connexion from './pages/Connexion';
import Espace from './pages/Espace';
import Fiche from './pages/Fiche';
import FicheEdit from './pages/FicheEdit';
import Home from './pages/Home';
import Livreurs from './pages/Livreurs';
import NotFound from './pages/NotFound';
import Recensement from './pages/Recensement';

// Chargées à la demande. Le recensement reste dans le fichier principal : il doit s'ouvrir sans réseau.
const Compte = lazy(() => import('./pages/Compte'));
const Demandes = lazy(() => import('./pages/Demandes'));
const Demande = lazy(() => import('./pages/Demande'));
const NouvelleDemande = lazy(() => import('./pages/NouvelleDemande'));
const Favoris = lazy(() => import('./pages/Favoris'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Gestion = lazy(() => import('./pages/gestion/Gestion'));
const Organisations = lazy(() => import('./pages/Organisations'));
const Offres = lazy(() => import('./pages/Offres'));
const Paiement = lazy(() => import('./pages/Paiement'));
const Legal = lazy(() => import('./pages/Legal'));
const Admin = lazy(() => import('./pages/admin/Admin'));

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="annuaire" element={<Annuaire />} />
        <Route path="livreurs" element={<Livreurs />} />
        <Route path="fiche/:id" element={<Fiche />} />
        <Route path="offres" element={<Offres />} />
        <Route path="legal/:document" element={<Legal />} />
        <Route path="connexion" element={<Connexion />} />

        <Route path="compte" element={<RequireRole><Compte /></RequireRole>} />
        <Route path="favoris" element={<RequireRole><Favoris /></RequireRole>} />
        <Route path="notifications" element={<RequireRole><Notifications /></RequireRole>} />
        <Route path="demandes" element={<RequireRole><Demandes /></RequireRole>} />
        <Route path="demandes/:id" element={<RequireRole><Demande /></RequireRole>} />
        <Route path="demander/:ficheId/:type" element={<RequireRole><NouvelleDemande /></RequireRole>} />
        <Route path="paiement" element={<RequireRole><Paiement /></RequireRole>} />

        <Route path="espace" element={<RequireRole><Espace /></RequireRole>} />
        <Route path="espace/fiches/nouvelle" element={<RequireRole><FicheEdit /></RequireRole>} />
        <Route path="espace/fiches/:id" element={<RequireRole><FicheEdit /></RequireRole>} />
        <Route path="espace/fiches/:id/gerer" element={<RequireRole><Gestion /></RequireRole>} />
        <Route path="espace/organisations" element={<RequireRole><Organisations /></RequireRole>} />
        <Route path="espace/recensement/nouveau" element={<RequireRole roles={['agent']}><Recensement key="nouveau" /></RequireRole>} />
        <Route path="espace/recensement/local/:localId" element={<RequireRole roles={['agent']}><Recensement key="local" /></RequireRole>} />
        <Route path="espace/recensement/:collecteId" element={<RequireRole roles={['agent']}><Recensement key="collecte" /></RequireRole>} />

        <Route path="admin" element={<RequireRole roles={BACK_OFFICE}><Admin /></RequireRole>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
