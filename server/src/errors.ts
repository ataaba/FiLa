export class ErreurApi extends Error {
  constructor(public statusCode: number, public code: string, message: string) {
    super(message);
  }
}
export const introuvable = (quoi = 'Ressource') => new ErreurApi(404, 'introuvable', `${quoi} introuvable.`);
export const interdit = (message = 'Accès refusé.') => new ErreurApi(403, 'acces_refuse', message);
export const conflit = (message: string) => new ErreurApi(409, 'conflit', message);
export const invalide = (message: string) => new ErreurApi(400, 'donnees_invalides', message);
export const indisponible = (message: string) => new ErreurApi(503, 'service_indisponible', message);
