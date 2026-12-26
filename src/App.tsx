import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import RequireRole from './components/RequireRole';
import Home from './pages/Home';
import Annuaire from './pages/Annuaire';
import Fiche from './pages/Fiche';
import Connexion from './pages/Connexion';
import Espace from './pages/Espace';
import FicheEdit from './pages/FicheEdit';
import NouveauRecensement from './pages/NouveauRecensement';
import Admin from './pages/Admin';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="annuaire" element={<Annuaire />} />
        <Route path="fiche/:id" element={<Fiche />} />
        <Route path="connexion" element={<Connexion />} />
        <Route path="espace" element={<RequireRole roles={['prestataire', 'agent']}><Espace /></RequireRole>} />
        <Route path="espace/fiches/nouvelle" element={<RequireRole roles={['prestataire']}><FicheEdit /></RequireRole>} />
        <Route path="espace/fiches/:id" element={<RequireRole roles={['prestataire']}><FicheEdit /></RequireRole>} />
        <Route path="espace/recensement/nouveau" element={<RequireRole roles={['agent']}><NouveauRecensement /></RequireRole>} />
        <Route path="admin" element={<RequireRole roles={['admin']}><Admin /></RequireRole>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
