export interface Config {
  production: boolean;
  port: number;
  hote: string;
  databaseUrl: string;
  authSecret: string;
  devCode?: string;
  corsOrigins: string[];
  proxy: boolean;
  totpObligatoire: boolean;
  dossierMedias: string;
  urlPublique: string;
  confirmationJours: number;
  smtpUrl?: string;
  courrielExpediteur: string;
  sms?: { url: string; jeton: string };
  yobou?: { url: string; entreprise: string; courriel: string; motDePasse: string; secretWebhook?: string; urlSuivi?: string; agenceDepart?: string };
  antivirus?: { hote: string; port: number };
  alerteCourriel?: string;
  contact: { courriel?: string; telephone?: string; adresse?: string };
  geocodageUrl?: string;
  metriquesJeton?: string;
}

export function chargerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL est obligatoire.');
  const authSecret = env.AUTH_SECRET ?? '';
  if (!authSecret) throw new Error('AUTH_SECRET est obligatoire.');
  if (production && authSecret.length < 32) throw new Error('AUTH_SECRET : 32 caractères minimum en production.');
  if (production && env.AUTH_DEV_CODE) throw new Error('AUTH_DEV_CODE est interdit en production.');
  if (env.YOBOU_URL && (!env.YOBOU_TENANT || !env.YOBOU_EMAIL || !env.YOBOU_PASSWORD)) {
    throw new Error('Yobou Colis : YOBOU_TENANT, YOBOU_EMAIL et YOBOU_PASSWORD sont obligatoires avec YOBOU_URL.');
  }
  return {
    production,
    port: Number(env.PORT ?? 3333),
    hote: env.HOST ?? '127.0.0.1',
    databaseUrl: env.DATABASE_URL,
    authSecret,
    devCode: env.AUTH_DEV_CODE || undefined,
    corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    proxy: env.TRUST_PROXY === 'true',
    totpObligatoire: env.TOTP_REQUIRED ? env.TOTP_REQUIRED === 'true' : production,
    dossierMedias: env.MEDIA_DIR ?? 'donnees/medias',
    urlPublique: env.PUBLIC_URL ?? 'http://localhost:5173',
    confirmationJours: Number(env.CONFIRMATION_DAYS ?? 180),
    smtpUrl: env.SMTP_URL || undefined,
    courrielExpediteur: env.MAIL_FROM ?? 'FiLa <ne-pas-repondre@fila.example>',
    sms: env.SMS_URL ? { url: env.SMS_URL, jeton: env.SMS_TOKEN ?? '' } : undefined,
    yobou: env.YOBOU_URL ? {
      url: env.YOBOU_URL, entreprise: env.YOBOU_TENANT!, courriel: env.YOBOU_EMAIL!, motDePasse: env.YOBOU_PASSWORD!,
      secretWebhook: env.YOBOU_WEBHOOK_SECRET || undefined, urlSuivi: env.YOBOU_TRACKING_URL || undefined,
      agenceDepart: env.YOBOU_ORIGIN_AGENCY || undefined,
    } : undefined,
    antivirus: env.CLAMAV_HOST ? { hote: env.CLAMAV_HOST, port: Number(env.CLAMAV_PORT ?? 3310) } : undefined,
    alerteCourriel: env.ALERT_EMAIL || undefined,
    contact: { courriel: env.CONTACT_EMAIL || undefined, telephone: env.CONTACT_PHONE || undefined, adresse: env.CONTACT_ADDRESS || undefined },
    geocodageUrl: env.GEOCODE_URL || undefined,
    metriquesJeton: env.METRICS_TOKEN || undefined,
  };
}
