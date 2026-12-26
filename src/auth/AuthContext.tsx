import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Role, Utilisateur } from '../types';
import { utilisateurs } from '../data/seed';

interface AuthValue {
  user: Utilisateur | null;
  connecter: (u: Utilisateur) => void;
  deconnecter: () => void;
  aLeRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);
const CLE = 'fila.session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Utilisateur | null>(null);

  useEffect(() => {
    const id = localStorage.getItem(CLE);
    setUser(utilisateurs.find((u) => u.id === id) ?? null);
  }, []);

  const connecter = useCallback((u: Utilisateur) => {
    localStorage.setItem(CLE, u.id);
    setUser(u);
  }, []);

  const deconnecter = useCallback(() => {
    localStorage.removeItem(CLE);
    setUser(null);
  }, []);

  const aLeRole = (...roles: Role[]) => !!user && roles.includes(user.role);

  return (
    <AuthContext.Provider value={{ user, connecter, deconnecter, aLeRole }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
