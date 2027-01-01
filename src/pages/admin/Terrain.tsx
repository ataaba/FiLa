import { useState, type FormEvent } from 'react';
import { affecterZones, creerMission, indicateurs, listerComptes, majMission } from '../../api/admin';
import { listerMissions } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import ChoixZone, { ChoixZones } from '../../components/ChoixZone';
import Etat from '../../components/Etat';
import Message, { Retour } from '../../components/Message';
import { aujourdhui, dateFr } from '../../lib/format';
import { useReferentiels } from '../../lib/referentiels';
import { useAction, useCharge } from '../../lib/requetes';
import type { StatutMission } from '../../types';

interface Agent { id: string; nom: string; zonesIds?: string[] }
const STATUTS: Record<StatutMission, string> = { ouverte: 'Ouverte', terminee: 'Terminée', annulee: 'Annulée' };

/** Agents connus : la liste des comptes est réservée aux administrateurs ; sinon, ceux qui ont déjà collecté. */
async function listerAgents(gestion: boolean): Promise<Agent[]> {
  if (!gestion) return (await indicateurs()).map((i) => ({ id: i.agentId, nom: i.nom }));
  const agents: Agent[] = [];
  for (let page = 1; page <= 25; page++) {
    const lot = await listerComptes('', page);
    agents.push(...lot.filter((c) => c.role === 'agent'));
    if (lot.length < 20) break;
  }
  return agents;
}

export default function Terrain() {
  const { peut } = useAuth();
  const { nomZone } = useReferentiels();
  const gestion = peut('comptes');
  const [zone, setZone] = useState('');
  const chiffres = useCharge(() => indicateurs(zone || undefined), [zone]);
  const agents = useCharge(() => listerAgents(gestion), [gestion]);
  const missions = useCharge(listerMissions, []);
  const action = useAction();
  const nomAgent = (id: string) => agents.data?.find((a) => a.id === id)?.nom ?? 'Agent';

  return (
    <>
      <h3>Qualité des collectes</h3>
      <label>Zone<ChoixZone vide="Toutes" valeur={zone} onChange={setZone} /></label>
      <Etat charge={chiffres}>
        {(l) => (l.length ? (
          <>
            <div className="defile"><table className="tableau">
              <thead><tr><th>Agent</th><th>Collectes</th><th>Validées</th><th>À corriger</th><th>Rejetées</th><th>Complétude</th></tr></thead>
              <tbody>{l.map((i) => <tr key={i.agentId}><td>{i.nom}</td><td>{i.collectes}</td><td>{i.validees}</td><td>{i.aCorriger}</td><td>{i.rejetees}</td><td>{i.completudePct} %</td></tr>)}</tbody>
            </table></div>
            {l.filter((i) => i.motifs?.length).map((i) => <details key={i.agentId}><summary>Motifs de rejet et de correction, {i.nom}</summary><ul>{i.motifs?.map((m, n) => <li key={n}>{m}</li>)}</ul></details>)}
          </>
        ) : <Message>Aucune collecte reçue.</Message>)}
      </Etat>

      <h3>Missions</h3>
      <Retour info={action.info} />
      <Etat charge={missions}>
        {(l) => (l.length ? (
          <ul className="espace-liste">
            {l.map((m) => (
              <li key={m.id} className="element">
                <strong>{m.titre}</strong>, {nomAgent(m.agentId)}, {nomZone(m.zoneId)}
                {m.echeance && <p className="petit">Avant le {dateFr(m.echeance)}</p>}
                <label>Statut
                  <select value={m.statut} disabled={action.occupe} onChange={(e) => action.lancer(() => majMission(m.id, e.target.value as StatutMission), 'Mission mise à jour.', missions.recharger)}>
                    {Object.entries(STATUTS).map(([k, s]) => <option key={k} value={k}>{s}</option>)}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        ) : <Message>Aucune mission.</Message>)}
      </Etat>
      <Etat charge={agents}>
        {(l) => (l.length ? <><NouvelleMission agents={l} recharger={missions.recharger} /><Affectation agents={l} gestion={gestion} /></>
          : <Message>{gestion ? 'Aucun compte agent. Créez-en un dans « Comptes ».' : 'Un agent apparaît ici après sa première collecte. Un administrateur peut affecter les nouveaux.'}</Message>)}
      </Etat>
    </>
  );
}

const ChoixAgent = ({ agents, valeur, onChange }: { agents: Agent[]; valeur: string; onChange: (id: string) => void }) => (
  <label>Agent
    <select value={valeur} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choisir un agent</option>
      {agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
    </select>
  </label>
);

function NouvelleMission({ agents, recharger }: { agents: Agent[]; recharger: () => void }) {
  const action = useAction();
  const [m, setM] = useState({ agentId: '', zoneId: '', titre: '', echeance: '' });
  const creer = (e: FormEvent) => {
    e.preventDefault();
    if (!m.agentId || !m.zoneId || !m.titre.trim()) return action.setInfo({ type: 'erreur', texte: 'Choisissez un agent, une zone et un titre.' });
    void action.lancer(() => creerMission({ ...m, titre: m.titre.trim(), echeance: m.echeance || undefined }), 'Mission créée. L’agent est prévenu.', () => { setM({ ...m, titre: '', echeance: '' }); recharger(); });
  };
  return (
    <form className="carte formulaire" onSubmit={creer}>
      <h3>Nouvelle mission</h3>
      <div className="grille-champs">
        <ChoixAgent agents={agents} valeur={m.agentId} onChange={(agentId) => setM({ ...m, agentId })} />
        <label>Zone<ChoixZone valeur={m.zoneId} onChange={(zoneId) => setM({ ...m, zoneId })} /></label>
        <label>Titre<input maxLength={200} value={m.titre} onChange={(e) => setM({ ...m, titre: e.target.value })} /></label>
        <label>Échéance<input type="date" min={aujourdhui()} value={m.echeance} onChange={(e) => setM({ ...m, echeance: e.target.value })} /></label>
      </div>
      <Retour info={action.info} />
      <button className="btn-principal" disabled={action.occupe}>Créer la mission</button>
    </form>
  );
}

function Affectation({ agents, gestion }: { agents: Agent[]; gestion: boolean }) {
  const action = useAction();
  const [agentId, setAgentId] = useState('');
  const [zones, setZones] = useState<string[]>([]);
  return (
    <div className="carte">
      <h3>Zones d’un agent</h3>
      <ChoixAgent agents={agents} valeur={agentId} onChange={(id) => { setAgentId(id); setZones(agents.find((a) => a.id === id)?.zonesIds ?? []); action.setInfo(null); }} />
      {agentId && (
        <>
          {!gestion && <Message>Les zones actuelles de l’agent ne s’affichent pas ici. Enregistrer les remplace toutes.</Message>}
          <ChoixZones libelle="Zones" valeurs={zones} onChange={setZones} />
          <button type="button" className="btn-secondaire" disabled={action.occupe || (!gestion && !zones.length)} onClick={() => action.lancer(() => affecterZones(agentId, zones), 'Zones enregistrées.')}>Enregistrer les zones</button>
        </>
      )}
      <Retour info={action.info} />
    </div>
  );
}
