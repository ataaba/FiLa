import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon, { type NomIcone } from '../components/Icon';
import { iconeSecteur } from '../lib/icones';
import { useReferentiels } from '../lib/referentiels';

const TEINTES = ['or', 'vert', 'corail'];

const ETAPES = [
  { icone: 'search' as NomIcone, titre: 'Cherchez', texte: 'Par activité ou par quartier. Pas besoin de GPS.' },
  { icone: 'phone' as NomIcone, titre: 'Contactez', texte: 'Appelez, écrivez sur WhatsApp ou ouvrez l’itinéraire.' },
  { icone: 'check' as NomIcone, titre: 'Faites confiance', texte: 'Les fiches vérifiées sont confirmées par notre équipe.' },
];

export default function Home() {
  const [q, setQ] = useState('');
  const { categories } = useReferentiels();
  const secteurs = categories.filter((c) => c.actif && !c.parentId);
  const navigate = useNavigate();
  const chercher = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/annuaire?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <div className="accueil">
      <section className="hero">
        <div className="hero-halo" aria-hidden="true" />
        <p className="hero-kicker"><Icon nom="bolt" size={14} /> L’annuaire du Sénégal</p>
        <h1>Trouvez le bon artisan, <span className="surligne">tout près de chez vous</span></h1>
        <p className="hero-texte">Commerces, artisans et prestataires, avec leurs horaires et leurs contacts.</p>

        <form className="recherche-hero" onSubmit={chercher} role="search">
          <label className="sr-only" htmlFor="q-accueil">Que cherchez-vous ?</label>
          <Icon nom="search" size={20} className="icone-champ" />
          <input id="q-accueil" type="search" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Boulangerie, couture, Médina…" />
          <button className="btn-or" type="submit">Rechercher</button>
        </form>
      </section>

      <section className="section">
        <h2 className="titre-section">Parcourir par activité</h2>
        <div className="grille-categories">
          {secteurs.map((c, i) => (
            <Link key={c.id} to={`/annuaire?categorie=${c.id}`} className={`tuile tuile-${TEINTES[i % 3]}`} style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
              <span className="tuile-icone"><Icon nom={iconeSecteur(c.nom)} size={26} /></span>
              <span className="tuile-libelle">{c.nom}</span>
              <Icon nom="arrow" size={18} className="tuile-fleche" />
            </Link>
          ))}
        </div>
      </section>

      <section className="section pro">
        <div className="pro-texte">
          <h2>Un colis à faire livrer ?</h2>
          <p>Trouvez un livreur selon le trajet, le véhicule et sa disponibilité.</p>
        </div>
        <Link className="btn-principal" to="/livreurs">Trouver un livreur <Icon nom="truck" size={18} /></Link>
      </section>

      <section className="section">
        <h2 className="titre-section">Comment ça marche</h2>
        <ol className="etapes">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="etape">
              <span className="etape-num">{i + 1}</span>
              <div>
                <h3>{e.titre}</h3>
                <p>{e.texte}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="section pro">
        <div className="pro-texte">
          <h2>Vous êtes un professionnel ?</h2>
          <p>Créez ou revendiquez votre fiche gratuitement pour apparaître dans l’annuaire.</p>
        </div>
        <Link className="btn-principal" to="/espace">Accéder à mon espace <Icon nom="arrow" size={18} /></Link>
      </section>
    </div>
  );
}
