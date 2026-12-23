import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { logger } from '../lib/logger.js';
import { sendResponse } from '../utils/response.js';
import { sendServerErrorEmail } from '../services/email.service.js';
import { env } from '../config/environment.js';
const TRANSIENT_PG_CODES = new Set(['57P01', '57P02', '57P03', '08001', '08006', 'ECONNRESET', 'ETIMEDOUT']);

export function isTransientPgConnectionError(err: any): boolean {
  let cursor = err;
  for (let depth = 0; depth < 4 && cursor; depth++) {
    const code = typeof cursor.code === 'string' ? cursor.code : '';
    const msg = typeof cursor.message === 'string' ? cursor.message : '';
    if (TRANSIENT_PG_CODES.has(code)) return true;
    if (
      /timeout exceeded when trying to connect|Connection terminated due to connection timeout|Connection terminated unexpectedly/i.test(
        msg
      )
    ) {
      return true;
    }
    cursor = cursor.cause;
  }
  return false;
}

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
  if (err instanceof AppError) {
    return sendResponse({
      res,
      statusCode: err.statusCode,
      success: false,
      message: err.message,
      data: {
        code: err.code,
        ...(err.details && { details: err.details })
      }
    });
  }

  // Handle specific PostgreSQL errors
  if (err.code === '23505') {
    // unique_violation
    return sendResponse({
      res,
      statusCode: 409,
      success: false,
      message: 'A record with this value already exists.',
      data: { code: ErrorCodes.DUPLICATE_KEY }
    });
  }

  if (err.code === '23503') {
    // foreign_key_violation
    return sendResponse({
      res,
      statusCode: 400,
      success: false,
      message: 'Referenced record does not exist.',
      data: { code: ErrorCodes.FOREIGN_KEY_VIOLATION }
    });
  }

  if (isTransientPgConnectionError(err)) {
    const rootMsg = err?.cause?.message || err?.message || 'Database connection timeout';
    logger.warn('[DB] Transient PostgreSQL connection error:', {
      path: req.originalUrl,
      method: req.method,
      message: rootMsg,
    });
    return sendResponse({
      res,
      statusCode: 503,
      success: false,
      message: 'Service is temporarily busy. Please try again in a moment.',
      data: { code: ErrorCodes.INTERNAL_ERROR }
    });
  }

  // Handle unexpected errors
  const causeMsg = err.cause ? (err.cause?.message || err.cause?.code || String(err.cause)) : null;
  logger.error('Unhandled error:', { err, ...(causeMsg ? { cause: err.cause } : {}) });

  const statusCode = err.status || 500;
  
  // Fire-and-forget an email alert for unexpected server errors (500s)

  if (statusCode >= 500 && env.nodeEnv === 'production') {
    const errorMessage = causeMsg ? `${err.message || 'Unknown error occurred'} (Cause: ${causeMsg})` : (err.message || 'Unknown error occurred');
    const stackTrace = err.stack ? (causeMsg ? `${err.stack}\nCause: ${err.cause?.stack || causeMsg}` : err.stack) : undefined;

    sendServerErrorEmail({
      timestamp: new Date().toISOString(),
      errorType: err.name || 'Unexpected Error',
      errorMessage,
      stackTrace,
      path: req.originalUrl,
      method: req.method,
      payload: req.body,
      user: req.user,
    }).catch(e => logger.error('[EMAIL-SERVICE] Failed to send server error email', e));
  }

  return sendResponse({
    res,
    statusCode,
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    data: { code: ErrorCodes.INTERNAL_ERROR }
  });
};
