import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

export default function Home() {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const chercher = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/annuaire?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <section className="accueil">
      <h1>Trouver un établissement ou un artisan près de chez vous</h1>
      <p className="intro">Recherchez par activité et par quartier. Aucun GPS n’est nécessaire.</p>
      <form className="recherche-grande" onSubmit={chercher} role="search">
        <label className="sr-only" htmlFor="q-accueil">Que cherchez-vous ?</label>
        <input id="q-accueil" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Ex. boulangerie, couture, Médina" />
        <button className="btn-principal" type="submit">Rechercher</button>
      </form>
      <div className="raccourcis">
        <Link to="/annuaire?categorie=c-alim">Alimentation</Link>
        <Link to="/annuaire?categorie=c-art">Artisanat</Link>
        <Link to="/annuaire?categorie=c-sante">Santé</Link>
      </div>
      <div className="carte">
        <h2>Vous êtes un professionnel ?</h2>
        <p>Créez ou revendiquez votre fiche pour être visible dans l’annuaire.</p>
        <Link className="btn-secondaire" to="/connexion">Accéder à mon espace</Link>
      </div>
    </section>
  );
}
