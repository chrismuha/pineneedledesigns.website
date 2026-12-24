import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '../..');
const rootDir = path.resolve(backendDir, '..');

const captureProcessEnv = () => {
  const captured = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && value !== '') captured[key] = value;
  }
  return captured;
};

const loadEnvFiles = () => {
  // Host-injected values (PM2, systemd, GitHub Actions) win for most settings.
  const hostEnv = captureProcessEnv();

  // Host settings win except MONGODB_URI, which is authoritative in backend/.env.
  const backendEnv = dotenv.config({ path: path.join(backendDir, '.env') });
  // Root .env may supply shared dev defaults (Clover, VAPID) without duplicating Mongo credentials.
  dotenv.config({ path: path.join(rootDir, '.env'), override: false });

  Object.assign(process.env, hostEnv);
  if (backendEnv.parsed?.MONGODB_URI) {
    process.env.MONGODB_URI = backendEnv.parsed.MONGODB_URI;
  }
};

loadEnvFiles();

export const maskMongoUri = (uri = '') => String(uri).replace(/\/\/([^:/@]+):([^@]+)@/, '//$1:***@');

export const getMongoDatabaseName = (uri = '') => {
  try {
    const normalized = String(uri)
      .replace(/^mongodb\+srv:/i, 'https:')
      .replace(/^mongodb:/i, 'https:');
    return decodeURIComponent(new URL(normalized).pathname.replace(/^\//, '') || '');
  } catch {
    return '';
  }
};

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pineneedledesigns';

if (process.env.NODE_ENV === 'production' && (!process.env.MONGODB_URI || mongoUri.includes('127.0.0.1') || mongoUri.includes('localhost'))) {
  throw new Error(
    'Production requires MONGODB_URI pointing to DigitalOcean MongoDB. '
    + 'Set the GitHub Actions secret MONGODB_URI and redeploy.',
  );
}

export const config = {
  port: Number(process.env.PORT) || 3001,
  isProduction: process.env.NODE_ENV === 'production',
  mongoUri,
  sessionSecret: process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'local-development-only'),
  appBaseUrl: process.env.APP_BASE_URL || (process.env.NODE_ENV === 'production'
    ? 'https://pineneedledesigns.store'
    : 'http://localhost:5203'),
  docsDir: path.join(rootDir, 'docs'),
  sessionDir: path.join(rootDir, '.sessions'),
  uploadsDir: path.join(rootDir, 'backend', 'uploads'),
  productionMediaOrigin: process.env.PRODUCTION_MEDIA_ORIGIN || 'https://pineneedledesigns.store',
  allowedOrigins: [
    'http://localhost:5203',
    'http://127.0.0.1:5203',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
    'https://pineneedledesigns.store',
    'https://www.pineneedledesigns.store',
  ],
  email: {
    sender: process.env.EMAIL,
    recipients: process.env.ORDER_EMAILS,
    resendFrom: process.env.RESEND_FROM || 'notifications@notifications.pineneedledesigns.store',
    resendApiKey: process.env.RESEND_API_KEY,
    appPassword: process.env.EMAIL_APP_PASSWORD,
  },
  paypal: {
    bookingDepositsEnabled: String(process.env.PAYPAL_BOOKING_DEPOSITS_ENABLED || '').toLowerCase() === 'true',
    clientId: process.env.PAYPAL_CLIENT_ID,
    clientSecret: process.env.PAYPAL_CLIENT_SECRET,
    sandboxClientId: process.env.SANDBOX_PAYPAL_CLIENT_ID,
    sandboxClientSecret: process.env.SANDBOX_PAYPAL_CLIENT_SECRET,
  },
  clover: {
    environment: process.env.CLOVER_ENVIRONMENT || 'sandbox',
    merchantId: process.env.CLOVER_MERCHANT_ID,
    accessToken: process.env.CLOVER_ACCESS_TOKEN || process.env.CLOVER_PRIVATE_TOKEN,
    pageConfigUuid: process.env.CLOVER_PAGE_CONFIG_UUID,
    webhookSecret: process.env.CLOVER_WEBHOOK_SECRET,
    bookingDepositsEnabled: String(process.env.CLOVER_BOOKING_DEPOSITS_ENABLED || 'true').toLowerCase() === 'true',
  },
  webPush: {
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT || 'mailto:orders@pineneedledesigns.store',
  },
  cloudflareAccess: {
    teamDomain: process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN || 'chrismuha.cloudflareaccess.com',
    audience: process.env.CLOUDFLARE_ACCESS_AUD || '3d74f00031bbb04310c544962709dc773d85c1c71c7fd1c86d6d2b4ce14df5eb',
  },
};

export const isLocalApp = config.appBaseUrl.includes('localhost')
  || config.appBaseUrl.includes('127.0.0.1')
  || config.appBaseUrl.startsWith('http://');
