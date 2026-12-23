import dotenv from 'dotenv';
import { logger } from '../lib/logger.js';

dotenv.config();

function getEnvStr(key: string, defaultValue?: string): string {
  const value = process.env[key] || defaultValue;
  if (value === undefined) {
    logger.warn(`Missing environment variable: ${key}`);
    return '';
  }
  return value;
}

function getEnvNum(key: string, defaultValue?: number): number {
  const value = process.env[key];
  if (!value) {
    if (defaultValue !== undefined) return defaultValue;
    logger.warn(`Missing environment variable: ${key}`);
    return 0;
  }
  const parsed = Number(value);
  if (isNaN(parsed)) {
    logger.error(`Environment variable ${key} is not a valid number: ${value}`);
    return defaultValue ?? 0;
  }
  return parsed;
}

function getEnvBool(key: string, defaultValue: boolean): boolean {
  const value = process.env[key];
  if (value === undefined || value === '') return defaultValue;
  return value.toLowerCase() === 'true' || value === '1';
}

export const DEFAULT_PG_POOL_MAX = 10;

export function resolvePgPoolMax(rawValue: string | undefined): number {
  if (!rawValue) return DEFAULT_PG_POOL_MAX;
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 1) {
    logger.error(
      `Environment variable PG_POOL_MAX is not a valid positive integer: ${rawValue}. Falling back to ${DEFAULT_PG_POOL_MAX}.`
    );
    return DEFAULT_PG_POOL_MAX;
  }
  return parsed;
}

const nodeEnv = getEnvStr('NODE_ENV', 'production');

export const env = {
  port: getEnvNum('PORT', 4000),
  nodeEnv,
  
  postgres: {
    user: getEnvStr('POSTGRES_USER', 'admin'),
    password: getEnvStr('POSTGRES_PASSWORD', 'your_password'),
    host: getEnvStr('POSTGRES_HOST', 'localhost'),
    database: getEnvStr('POSTGRES_DB', 'samadhandb'),
    port: getEnvNum('POSTGRES_PORT', 5432),
    poolMax: resolvePgPoolMax(process.env.PG_POOL_MAX),
    ssl: getEnvBool('POSTGRES_SSL', nodeEnv === 'development'),
  },

  redis: {
    host: getEnvStr('REDIS_HOST', 'localhost'),
    port: getEnvNum('REDIS_PORT', 6379),
    password: getEnvStr('REDIS_PASSWORD', ''),
  },

  jwt: {
    secret: getEnvStr('JWT_SECRET', 'secret'),
    refreshSecret: getEnvStr('JWT_REFRESH_SECRET', 'refresh_secret'),
    expiresIn: getEnvStr('JWT_EXPIRES_IN', '3d'),
    refreshExpiresIn: getEnvStr('JWT_REFRESH_EXPIRES_IN', '7d'),
  },

  cors: {
    origin: getEnvStr('CORS_ORIGIN', 'http://localhost:3000'),
  },

  helpdeskEmail: getEnvStr('HELPDESK_EMAIL', ''),
  ceoEmail: getEnvStr('CEO_EMAIL', ''),
  arunavEmail: getEnvStr('ARUNAV_EMAIL', ''),
  resendServiceApiKey: getEnvStr('EMAIL_SERVICE_API_KEY', ''),
  resendServiceDomain: getEnvStr('EMAIL_SERVICE_DOMAIN', ''),

  sms: {
    baseUrl: getEnvStr('SMS_BASE_URL', ''),
    apiKey: getEnvStr('SMS_API_KEY', ''),
    route: getEnvStr('SMS_ROUTE', ''),
    sender: getEnvStr('SMS_SENDER', ''),
  },

  crmApiUrl: getEnvStr('CRM_API_URL', ''),
  crmNewApiUrl: getEnvStr('CRM_NEW_API_URL', ''),
  crmApiKey: getEnvStr('CRM_API_KEY', ''),

  bahiKhataApiUrl: getEnvStr('BAHIKHATA_API_URL', ''),
  bahiKhataApiKey: getEnvStr('BAHIKHATA_API_KEY', ''),
  googleProjectId: getEnvStr('GOOGLE_CLOUD_PROJECT_ID', ''),
  googleTranslateApiKey: getEnvStr('GOOGLE_CLOUD_APPLICATION_CREDENTIALS', ''),

  bharatRadius: {
    baseUrl: getEnvStr('BHARATRADIUS_BASE_URL', 'https://bharatradius.com').replace(/\/+$/, ''),
    customerKey: getEnvStr('BHARATRADIUS_CUSTOMER_KEY', ''),
    staffKey: getEnvStr('BHARATRADIUS_STAFF_KEY', ''),
    opsKey: getEnvStr('BHARATRADIUS_OPS_KEY', ''),
    // Live BharatRadius uses Authorization: Bearer <key>
    authHeader: getEnvStr('BHARATRADIUS_AUTH_HEADER', 'Authorization'),
  },

  notifications: {
    // Publish ticket events to the Notification Service queue.
    queueEnabled: getEnvBool('NOTIFICATION_QUEUE_ENABLED', false),
    // Comma-separated event types to publish, or '*' for all (staged rollout).
    queueEvents: getEnvStr('NOTIFICATION_QUEUE_EVENTS', '*'),
    // Old in-process Expo push for tickets. Turn off once the Notification Service is verified.
    legacyTicketPushEnabled: getEnvBool('LEGACY_TICKET_PUSH_ENABLED', true),
  },

  calls: {
    // Hand call pushes to the Notification Service "calls" queue (APNs VoIP / FCM). Off = old in-process Expo push.
    queueEnabled: getEnvBool('CALL_QUEUE_ENABLED', false),
  },
};

export const isProd = env.nodeEnv === 'production';
