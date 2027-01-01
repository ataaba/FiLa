import { Component, type ReactNode } from 'react';

/** Évite l'écran blanc : une page en échec (ou non chargée hors ligne) laisse le reste utilisable. */
export default class ErreurPage extends Component<{ children: ReactNode }, { echec: boolean }> {
  state = { echec: false };
  static getDerivedStateFromError() { return { echec: true }; }
  render() {
    if (!this.state.echec) return this.props.children;
    return (
      <section className="carte" role="alert">
        <h1>Cette page n’a pas pu s’ouvrir</h1>
        <p>Vérifiez votre connexion, puis rechargez. Vos brouillons restent sur l’appareil.</p>
        <button type="button" className="btn-principal" onClick={() => window.location.reload()}>Recharger</button>
      </section>
    );
  }
}
