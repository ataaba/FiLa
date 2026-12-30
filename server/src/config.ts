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
  antivirus?: { hote: string; port: number };
  s3?: { url: string; seau: string; cle: string; secret: string; region: string };
  ffmpeg?: string;
  dexpay?: { url: string; cle: string; secret: string; urlRetour: string; urlWebhook: string; fraisAuClient: boolean };
  alerteCourriel?: string;
  contact: { courriel: string; telephone: string; adresse: string };
  // Numéro WhatsApp qui reçoit les confirmations de compte envoyées par les utilisateurs.
  whatsappSupport: string;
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
  if (env.S3_ENDPOINT && (!env.S3_BUCKET || !env.S3_ACCESS_KEY || !env.S3_SECRET_KEY)) {
    throw new Error('Stockage S3 : S3_BUCKET, S3_ACCESS_KEY et S3_SECRET_KEY sont obligatoires avec S3_ENDPOINT.');
  }
  if (env.DEXPAY_API_URL && (!env.DEXPAY_PUBLIC_KEY || !env.DEXPAY_API_SECRET || !env.PAYMENT_RETURN_URL || !env.API_PUBLIC_URL)) {
    throw new Error('Dexpay : DEXPAY_PUBLIC_KEY, DEXPAY_API_SECRET, PAYMENT_RETURN_URL et API_PUBLIC_URL sont obligatoires.');
  }
  // De vrais paiements ne partent que de la production, et par une liaison chiffrée.
  if (!production && env.DEXPAY_API_SECRET?.startsWith('sk_live_')) throw new Error('Clé Dexpay réelle refusée hors production.');
  if (production && env.DEXPAY_API_URL && !env.DEXPAY_API_URL.startsWith('https://')) throw new Error('DEXPAY_API_URL doit être en HTTPS.');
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
    s3: env.S3_ENDPOINT ? {
      url: env.S3_ENDPOINT, seau: env.S3_BUCKET!, cle: env.S3_ACCESS_KEY!, secret: env.S3_SECRET_KEY!, region: env.S3_REGION || 'us-east-1',
    } : undefined,
    ffmpeg: env.FFMPEG_PATH || undefined,
    dexpay: env.DEXPAY_API_URL ? {
      url: env.DEXPAY_API_URL.replace(/\/$/, ''), cle: env.DEXPAY_PUBLIC_KEY!, secret: env.DEXPAY_API_SECRET!,
      urlRetour: env.PAYMENT_RETURN_URL!, urlWebhook: `${env.API_PUBLIC_URL!.replace(/\/$/, '')}/api/v1/webhooks/dexpay`,
      fraisAuClient: env.DEXPAY_CLIENT_PAYS_FEES !== 'false',
    } : undefined,
    antivirus: env.CLAMAV_HOST ? { hote: env.CLAMAV_HOST, port: Number(env.CLAMAV_PORT ?? 3310) } : undefined,
    alerteCourriel: env.ALERT_EMAIL || undefined,
    // Coordonnées publiées sur https://ataabaexpertise.org/mentions-legales.
    contact: {
      courriel: env.CONTACT_EMAIL || 'contact@ataabaexpertise.com',
      telephone: env.CONTACT_PHONE || '+221 78 751 72 72, +221 77 451 12 33',
      adresse: env.CONTACT_ADDRESS || 'Fayenne Dangou Nord, Rufisque, Sénégal',
    },
    whatsappSupport: env.SUPPORT_WHATSAPP || '+221787517272',
    geocodageUrl: env.GEOCODE_URL || undefined,
    metriquesJeton: env.METRICS_TOKEN || undefined,
  };
}
