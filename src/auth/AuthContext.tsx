import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { moi, seDeconnecter } from '../api/client';
import { ecrireJeton, lireJeton, SESSION_EXPIREE } from '../api/http';
import { peut, type Permission } from '../lib/droits';
import type { Confirmation, Role, Session, Utilisateur } from '../types';

interface AuthValue {
  user: Utilisateur | null;
  /** La session s'est terminée sans action de la personne. */
  expiree: boolean;
  connecter: (s: Session, confirmation?: Confirmation) => void;
  deconnecter: () => void;
  /** Relit le compte : le rôle change quand on crée une fiche ou un profil livreur. */
  rafraichir: () => Promise<void>;
  aLeRole: (...roles: Role[]) => boolean;
  peut: (p: Permission) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);
const CLE = 'fila.utilisateur';
const CLE_CONFIRMATION = 'fila.confirmation';

/** Compte gardé sur l'appareil : un agent sans réseau doit retrouver ses brouillons. */
function compteLocal(): Utilisateur | null {
  try {
    return lireJeton() ? (JSON.parse(localStorage.getItem(CLE) ?? 'null') as Utilisateur | null) : null;
  } catch {
    return null;
  }
}

/** Code à envoyer par WhatsApp après l'inscription. */
export function lireConfirmation(): Confirmation | null {
  try { return JSON.parse(localStorage.getItem(CLE_CONFIRMATION) ?? 'null') as Confirmation | null; } catch { return null; }
}
export const oublierConfirmation = () => localStorage.removeItem(CLE_CONFIRMATION);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Utilisateur | null>(compteLocal);
  const [expiree, setExpiree] = useState(false);

  const garder = useCallback((u: Utilisateur | null) => {
    if (u) localStorage.setItem(CLE, JSON.stringify(u));
    else {
      localStorage.removeItem(CLE);
      ecrireJeton(null);
      oublierConfirmation();
    }
    setUser(u);
  }, []);

  const rafraichir = useCallback(async () => {
    const jeton = lireJeton();
    if (!jeton) return;
    const u = await moi().catch(() => null);
    // Une déconnexion a pu avoir lieu pendant l'appel.
    if (u && lireJeton() === jeton) garder(u);
  }, [garder]);

  useEffect(() => {
    const fin = () => { garder(null); setExpiree(true); };
    window.addEventListener(SESSION_EXPIREE, fin);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- relecture du compte au démarrage
    void rafraichir();
    return () => window.removeEventListener(SESSION_EXPIREE, fin);
  }, [garder, rafraichir]);

  const valeur = useMemo<AuthValue>(() => ({
    user,
    expiree,
    connecter: (s, confirmation) => {
      ecrireJeton(s.jeton);
      if (confirmation) localStorage.setItem(CLE_CONFIRMATION, JSON.stringify(confirmation));
      setExpiree(false);
      garder(s.utilisateur);
    },
    deconnecter: () => {
      // L'appel part avec le jeton, effacé juste après ; sans réseau, la session expire seule.
      void seDeconnecter().catch(() => undefined);
      garder(null);
    },
    rafraichir,
    aLeRole: (...roles) => !!user && roles.includes(user.role),
    peut: (p) => peut(user?.role, p),
  }), [user, expiree, garder, rafraichir]);

  return <AuthContext.Provider value={valeur}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
