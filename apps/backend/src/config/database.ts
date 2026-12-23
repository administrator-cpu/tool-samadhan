import { Pool, PoolClient } from 'pg';
import { env } from './environment.js';
import { logger } from '../lib/logger.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../database/drizzle/schema.js';

export const postgresPool = new Pool({
  user: env.postgres.user,
  password: env.postgres.password,
  host: env.postgres.host,
  database: env.postgres.database,
  port: env.postgres.port,
  max: env.postgres.poolMax,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 15_000,
  query_timeout: 15_000,
  statement_timeout: 15_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  ssl: env.postgres.ssl ? { rejectUnauthorized: false } : false,
});

postgresPool.on('connect', (client) => {
});

export const db = drizzle(postgresPool, { schema });

logger.info(`[DB] Attempting to connect to ${env.postgres.host}:${env.postgres.port} (SSL: ${env.postgres.ssl ? 'enabled' : 'disabled'}, pool max: ${env.postgres.poolMax})...`);

postgresPool.on('error', (err) => {
  logger.error('Unexpected PostgreSQL pool error:', err);
});


