import { useState } from 'react';
import { marquerLue, mesNotifications, NOTIFICATIONS_LUES } from '../api/client';
import Etat from '../components/Etat';
import Message, { Retour } from '../components/Message';
import { dateHeureFr } from '../lib/format';
import { useAction, useCharge } from '../lib/requetes';

export default function Notifications() {
  const charge = useCharge(mesNotifications, []);
  const action = useAction();
  const [lues, setLues] = useState<string[]>([]);
  const lire = (ids: string[]) => action.lancer(() => Promise.all(ids.map(marquerLue)), undefined, () => {
    setLues((l) => [...l, ...ids]);
    window.dispatchEvent(new Event(NOTIFICATIONS_LUES));
  });
  return (
    <section>
      <h1>Notifications</h1>
      <Retour info={action.info} />
      <Etat charge={charge}>
        {(liste) => {
          const nonLues = liste.filter((n) => !n.lueLe && !lues.includes(n.id));
          if (!liste.length) return <Message>Aucune notification.</Message>;
          return (
            <>
              {nonLues.length > 1 && (
                <button type="button" className="btn-secondaire" disabled={action.occupe} onClick={() => lire(nonLues.map((n) => n.id))}>Tout marquer comme lu</button>
              )}
              <ul className="espace-liste">
                {liste.map((n) => {
                  const nouvelle = nonLues.includes(n);
                  return (
                    <li key={n.id} className={nouvelle ? 'element element-nonlu' : 'element'}>
                      <strong>{n.titre}</strong>
                      <p>{n.corps}</p>
                      <p className="petit">{dateHeureFr(n.date)}</p>
                      {nouvelle && <button type="button" className="btn-discret" disabled={action.occupe} onClick={() => lire([n.id])}>Marquer comme lue</button>}
                    </li>
                  );
                })}
              </ul>
            </>
          );
        }}
      </Etat>
    </section>
  );
}
