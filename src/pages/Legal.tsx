import { useParams } from 'react-router-dom';
import { lireDocument } from '../api/client';
import Etat from '../components/Etat';
import { dateFr } from '../lib/format';
import { useCharge } from '../lib/requetes';
import NotFound from './NotFound';

const DOCUMENTS = ['mentions-legales', 'confidentialite', 'cgu'];

export default function Legal() {
  const { document: nom = '' } = useParams();
  return DOCUMENTS.includes(nom) ? <Texte key={nom} nom={nom} /> : <NotFound />;
}

function Texte({ nom }: { nom: string }) {
  const charge = useCharge(() => lireDocument(nom), [nom]);
  return (
    <Etat charge={charge}>
      {(d) => (
        <article className="carte texte-long">
          <h1>{d.titre}</h1>
          <p className="petit">Version du {dateFr(d.version)}</p>
          {d.sections.map((s) => <section key={s.titre}><h2>{s.titre}</h2><p>{s.texte}</p></section>)}
        </article>
      )}
    </Etat>
  );
}
