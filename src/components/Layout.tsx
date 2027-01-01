import { Suspense, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { mesNotifications, NOTIFICATIONS_LUES } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { BACK_OFFICE } from '../lib/droits';
import { useCharge } from '../lib/requetes';
import { useEnLigne } from '../lib/useEnLigne';
import ErreurPage from './ErreurPage';
import Icon, { type NomIcone } from './Icon';

interface Onglet { to: string; libelle: string; icone: NomIcone }

export default function Layout() {
  const { user, deconnecter } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const enLigne = useEnLigne();
  const navigation = useNavigationType();
  // Une nouvelle page s'ouvre en haut ; le retour arrière garde la position.
  useEffect(() => { if (navigation !== 'POP') window.scrollTo(0, 0); }, [location.pathname, navigation]);

  const onglets: Onglet[] = [
    { to: '/', libelle: 'Accueil', icone: 'home' },
    { to: '/annuaire', libelle: 'Annuaire', icone: 'search' },
  ];
  if (!user) onglets.push({ to: '/livreurs', libelle: 'Livreurs', icone: 'truck' });
  else {
    if (user.role === 'agent') onglets.push({ to: '/espace', libelle: 'Recensement', icone: 'pin' });
    else if (BACK_OFFICE.includes(user.role)) onglets.push({ to: '/admin', libelle: 'Gestion', icone: 'shield' });
    else onglets.push({ to: '/espace', libelle: user.role === 'utilisateur' ? 'Espace pro' : 'Mes fiches', icone: 'store' });
    onglets.push({ to: '/demandes', libelle: 'Demandes', icone: 'chat' });
  }
  onglets.push(user ? { to: '/compte', libelle: 'Compte', icone: 'user' } : { to: '/connexion', libelle: 'Connexion', icone: 'user' });
  const bureau = user ? [...onglets.slice(0, 2), { to: '/livreurs', libelle: 'Livreurs' }, ...onglets.slice(2)] : onglets.slice(0, -1);

  return (
    <div className="app" data-route={location.pathname.split('/')[1] || 'accueil'}>
      <a className="lien-evitement" href="#contenu">Aller au contenu</a>
      <header className="entete">
        <div className="entete-ligne">
          <Link to="/" className="marque" aria-label="FiLa, accueil">
            <img src="/logo.svg" alt="FiLa" className="logo" />
          </Link>
          <nav className="nav-bureau" aria-label="Navigation principale">
            {bureau.map((o) => <NavLink key={o.to} to={o.to} end={o.to === '/'}>{o.libelle}</NavLink>)}
          </nav>
          <div className="entete-actions">
            {user ? (
              <>
                <Cloche compte={user.id} page={location.pathname} />
                <button className="btn-discret deconnexion" onClick={() => { deconnecter(); navigate('/'); }}>
                  <Icon nom="logout" size={18} /><span>Quitter</span>
                </button>
              </>
            ) : <Link className="btn-or" to="/connexion">Connexion</Link>}
          </div>
        </div>
      </header>

      {!enLigne && <div className="bandeau-hors-ligne" role="status">Hors ligne : seules les pages déjà consultées et vos brouillons sont disponibles.</div>}

      <main id="contenu" className="contenu">
        <div key={location.pathname} className="page-anim">
          <ErreurPage>
            <Suspense fallback={<p className="chargement" role="status">Chargement…</p>}><Outlet /></Suspense>
          </ErreurPage>
        </div>
      </main>

      <nav className="tabbar" aria-label="Navigation mobile">
        {onglets.map((o) => (
          <NavLink key={o.to} to={o.to} end={o.to === '/'} className="tab">
            <Icon nom={o.icone} size={22} />
            <span>{o.libelle}</span>
          </NavLink>
        ))}
      </nav>

      <footer className="pied">
        <img src="/logo-mark.svg" alt="" className="pied-logo" />
        <p>FiLa, un service d’ATAABA Expertise</p>
        <nav aria-label="Informations">
          <Link to="/offres">Offres</Link>
          <Link to="/legal/mentions-legales">Mentions légales</Link>
          <Link to="/legal/confidentialite">Confidentialité</Link>
          <Link to="/legal/cgu">Conditions d’utilisation</Link>
        </nav>
      </footer>
    </div>
  );
}

function Cloche({ compte, page }: { compte: string; page: string }) {
  // Relues à chaque changement de page : l'API n'a pas de canal temps réel.
  const { data, recharger } = useCharge(mesNotifications, [compte, page]);
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_LUES, recharger);
    return () => window.removeEventListener(NOTIFICATIONS_LUES, recharger);
  }, [recharger]);
  const nonLues = data?.filter((n) => !n.lueLe).length ?? 0;
  return (
    <Link to="/notifications" className="cloche" aria-label={nonLues ? `Notifications, ${nonLues} non lues` : 'Notifications'}>
      <Icon nom="bell" size={22} />
      {nonLues > 0 && <span className="cloche-nombre" aria-hidden="true">{nonLues}</span>}
    </Link>
  );
}
