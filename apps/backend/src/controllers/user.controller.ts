import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';
import { UserService } from '../services/user.service.js';
import { PasswordResetService } from '../services/password-reset.service.js';
import { isProd, env } from '../config/environment.js';
import { sendResponse } from '../utils/response.js';
import { UserRole, isCustomerRole } from '../types/dto.js';
import { PushTokenRepository } from '../repositories/index.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { logger } from '../lib/logger.js';


const cookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: 'strict' as const,
};

export class UserController {
  static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.loginUser(req.body, {
        userAgent: req.headers['user-agent'] || '',
        ipAddress: req.ip || '',
      });

      res.cookie('accessToken', result.accessToken, { ...cookieOptions, maxAge: 3 * 24 * 60 * 60 * 1000 });
      res.cookie('refreshToken', result.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });

      return sendResponse({
        res,
        message: 'Login successful',
        data: { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken }
      });
    } catch (error) {
      next(error);
    }
  }

  static async loginWithPhone(req: Request, res: Response, next: NextFunction) {
    try {
      const forwardedFor = req.headers['x-forwarded-for'];
      const rawIp = Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : typeof forwardedFor === 'string'
          ? forwardedFor.split(',')[0].trim()
          : req.ip || '';
      const clientIp = rawIp.replace(/^::ffff:/, '');

      const result = await AuthService.loginEndUserByPhone(req.body.phone, {
        userAgent: req.headers['user-agent'] || '',
        ipAddress: clientIp,
        deviceId: req.body.deviceId,
      });

      res.cookie('accessToken', result.accessToken, { ...cookieOptions, maxAge: 3 * 24 * 60 * 60 * 1000 });
      res.cookie('refreshToken', result.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });

      return sendResponse({
        res,
        message: 'Login successful',
        data: { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken }
      });
    } catch (error) {
      next(error);
    }
  }

  static async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const refreshToken =
        req.cookies?.refreshToken ||
        req.body?.refreshToken ||
        (req.headers['x-refresh-token'] as string | undefined);
      if (!refreshToken) {
        return sendResponse({ res, statusCode: 401, success: false, message: 'Refresh token required' });
      }

      const result = await AuthService.refreshSession(refreshToken, {
        userAgent: req.headers['user-agent'] || '',
        ipAddress: req.ip || '',
      });

      res.cookie('accessToken', result.accessToken, { ...cookieOptions, maxAge: 3 * 24 * 60 * 60 * 1000 });
      res.cookie('refreshToken', result.refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });

      return sendResponse({
        res,
        message: 'Token refreshed',
        data: { user: result.user, accessToken: result.accessToken, refreshToken: result.refreshToken }
      });
    } catch (error) {
      next(error);
    }
  }

  static async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
      const authHeader = req.headers.authorization;
      const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : req.cookies?.accessToken;
      try {
        if (refreshToken) {
          await AuthService.logoutSession(refreshToken);
        } else if (accessToken) {
          // Mobile app sends only the access token; end that session too.
          await AuthService.logoutByAccessToken(accessToken);
        }
      } catch (err: any) {
        // Never trap a user from signing out if Postgres has a transient blip; cookies are still cleared below.
        logger.warn('[AUTH] Session revocation failed during logout; clearing cookies anyway', {
          err: err?.message,
        });
      }

      res.clearCookie('accessToken');
      res.clearCookie('refreshToken');
      return sendResponse({ res, message: 'Logged out successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async registerEmployee(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await UserService.createEmployee(req.body);
      return sendResponse({ res, statusCode: 201, message: 'Employee registered', data: result.user });
    } catch (error) {
      next(error);
    }
  }

  static async registerCustomer(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await UserService.createCustomer(req.body);
      return sendResponse({ res, statusCode: 201, message: 'Customer registered', data: result.user });
    } catch (error) {
      next(error);
    }
  }

  static async getAllEmployees(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as unknown as string) || 1;
      const limit = parseInt(req.query.limit as unknown as string) || 10;
      const data = await UserService.listAllEmployees(page, limit);
      return sendResponse({ res, data });
    } catch (error) {
      next(error);
    }
  }

  static async getAllAgents(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await UserService.listAllAgents();
      return sendResponse({ res, data });
    } catch (error) {
      next(error);
    }
  }

  static async getAllCustomers(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as unknown as string) || 1;
      const limit = parseInt(req.query.limit as unknown as string) || 10;
      const search = (req.query.search as string) || undefined;
      const data = await UserService.listAllCustomers(page, limit, search);
      return sendResponse({ res, data });
    } catch (error) {
      next(error);
    }
  }

  static async getAllNotLinkedCustomers(req: Request, res: Response, next: NextFunction) {
    try {
      
      const data = await UserService.listAllNotLinkedCustomers();
      return sendResponse({ res, data });
    } catch (error) {
      next(error);
    }
  }

  static async updateEmployee(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await UserService.updateEmployee((req.params.id as string), req.body);
      return sendResponse({ res, message: 'Employee updated successfully', data });
    } catch (error) {
      next(error);
    }
  }

  static async deleteEmployee(req: Request, res: Response, next: NextFunction) {
    try {
      await UserService.deleteEmployee((req.params.id as string));
      return sendResponse({ res, message: 'Employee deleted successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async updateCustomer(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await UserService.updateCustomer((req.params.id as string), req.body);
      return sendResponse({ res, message: 'Customer updated successfully', data });
    } catch (error) {
      next(error);
    }
  }

  static async updateCustomerStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const { is_active } = req.body;
      if (typeof is_active !== 'boolean') {
        return next(new AppError(400, 'is_active (boolean) is required', ErrorCodes.VALIDATION_ERROR));
      }

      const data = await UserService.updateCustomerStatus((req.params.id as string), is_active);
      return sendResponse({
        res,
        message: is_active ? 'Customer activated successfully' : 'Customer deactivated successfully',
        data
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteCustomer(req: Request, res: Response, next: NextFunction) {
    try {
      await UserService.deleteCustomer((req.params.id as string));
      return sendResponse({ res, message: 'Customer deleted successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      await UserService.updatePassword(req.user!.userId, req.body);
      
      // Logout the user from this current session too so they must re-login with new password
      res.clearCookie('accessToken');
      res.clearCookie('refreshToken');
      
      return sendResponse({ res, message: 'Password updated successfully. Please log in again.' });
    } catch (error) {
      next(error);
    }
  }

  static async updateProfile(req: Request, res: Response, next: NextFunction) {
    try {
      if (isCustomerRole(req.user!.role)) {
        return sendResponse({ res, statusCode: 403, success: false, message: 'Customers are not allowed to update profile details' });
      }
      const user = await UserService.updateUserProfile(req.user!.userId, req.body);
      return sendResponse({ res, message: 'Profile updated successfully', data: { user } });
    } catch (error) {
      next(error);
    }
  }

  static async uploadProfileImage(req: Request, res: Response, next: NextFunction) {
    try {
      // The profile-upload.middleware attaches the URL to req.body.profile_image
      const profileImageUrl = req.body.profile_image;
      if (!profileImageUrl) {
        return sendResponse({ res, statusCode: 400, message: 'Upload failed' });
      }
      
      const user = await UserService.updateUserProfile(req.user!.userId, { profile_image: profileImageUrl });
      return sendResponse({ res, message: 'Profile image uploaded successfully', data: { user } });
    } catch (error) {
      next(error);
    }
  }

  static async removeProfileImage(req: Request, res: Response, next: NextFunction) {
    try {
      // Set profile_image to null in DB
      const user = await UserService.updateUserProfile(req.user!.userId, { profile_image: null });
      return sendResponse({ res, message: 'Profile image removed successfully', data: { user } });
    } catch (error) {
      next(error);
    }
  }

  static async getCurrentUser(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UserService.getCurrentUserDetails(req.user!.userId);
      return sendResponse({ res, data: { user } });
    } catch (error) {
      next(error);
    }
  }

  static async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await PasswordResetService.requestPasswordReset(req.body.email);
      return sendResponse({ 
        res, 
        message: result.message,
        data: {
          alreadySent: result.alreadySent,
          remainingSeconds: result.remainingSeconds
        }
      });
    } catch (error) {
      next(error);
    }
  }

  static async verifyOtp(req: Request, res: Response, next: NextFunction) {
    try {
      await PasswordResetService.verifyOtp(req.body.email, req.body.otpCode);
      return sendResponse({ res, message: 'OTP verified successfully. You may now reset your password.' });
    } catch (error) {
      next(error);
    }
  }

  static async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      await PasswordResetService.completePasswordReset(req.body.email, req.body.otpCode, req.body.newPassword);
      return sendResponse({ res, message: 'Password has been reset successfully. You can now login.' });
    } catch (error) {
      next(error);
    }
  }

  static async getMyConnections(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UserService.getCurrentUserDetails(req.user!.userId);
      if (!user) return sendResponse({ res, statusCode: 404, success: false, message: 'User not found' });

      const { connections } = await UserService.getCustomerConnectionsFromCrm(user.name);

      return sendResponse({ res, data: { connections } });
    } catch (error) {
      next(error);
    }
  }



  static async getOutstandingBalance(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await UserService.getCurrentUserDetails(req.user!.userId);
      if (!user) return sendResponse({ res, statusCode: 404, success: false, message: 'User not found' });
      
      const customerName = user.name?.trim();
      if (!customerName) return sendResponse({ res, statusCode: 400, message: 'Customer name is required' });

      const outstandingBalance = await UserService.getOutstandingBalance(customerName);
      return sendResponse({ res, data: { outstandingBalance } });
    } catch (error) {
      next(error);
    }
  }

  static async getCustomerConnectionsByEmail(req: Request, res: Response, next: NextFunction) {
    try {
      const emailQuery = req.query.email as string;
      if (!emailQuery) {
        return sendResponse({ res, statusCode: 400, message: 'Email is required' });
      }

      const email = emailQuery.trim().toLowerCase();

      const user = await UserService.getUserByEmail(email);
      if (!user || user.role !== 'USER') {
        return sendResponse({ res, statusCode: 404, success: false, message: "This customer doesn't exist" });
      }

      if (user.is_active === false) {
        return sendResponse({
          res,
          statusCode: 400,
          success: false,
          message: 'Customer account is inactive.',
          data: { code: ErrorCodes.CUSTOMER_INACTIVE }
        });
      }

      try {
        const { crmFound, connections } = await UserService.getCustomerConnectionsFromCrm(user.name);
        return sendResponse({ res, data: { name: user.name, connections, crmFound } });
      } catch (crmError: any) {
        return sendResponse({ 
          res, 
          statusCode: 502, 
          success: false, 
          message: "Unable to communicate with the CRM. Please try again later." 
        });
      }
    } catch (error) {
      next(error);
    }
  }

  static async getCustomerConnectionsById(req: Request, res: Response, next: NextFunction) {
    try {
      const customerRowId = req.params.id as string;
      const user = await UserService.getCustomerUserByRowId(customerRowId);
      if (!user) {
        return sendResponse({ res, statusCode: 404, success: false, message: 'Customer or User not found' });
      }

      // Only legacy B2B customers (USER) exist in CRM; END_USER subscribers live in BharatRadius
      if (user.role !== UserRole.USER) {
        return sendResponse({ res, data: { connections: [], crmFound: false } });
      }

      try {
        const { crmFound, connections } = await UserService.getCustomerConnectionsFromCrm(user.name);
        return sendResponse({ res, data: { connections, crmFound } });
      } catch (crmError: any) {
        return sendResponse({
          res,
          statusCode: 502,
          success: false,
          message: 'Unable to communicate with the CRM. Please try again later.',
        });
      }
    } catch (error) {
      next(error);
    }
  }

  static async getCustomerMetricsById(req: Request, res: Response, next: NextFunction) {
    try {
      const customerRowId = parseInt(req.params.id as string, 10);
      const circuitId = (req.query.circuitId as string) || undefined;
      let totalCircuits = req.query.totalCircuits ? parseInt(req.query.totalCircuits as string, 10) : undefined;
      if (Number.isNaN(totalCircuits)) totalCircuits = undefined;

      const { MetricService } = await import('../services/metric.service.js');
      const metrics = await MetricService.getCustomerMetricsByCustomerId(customerRowId, circuitId || null, totalCircuits);
      return sendResponse({ res, data: metrics });
    } catch (error) {
      next(error);
    }
  }

  static async addPushToken(req: Request, res: Response, next: NextFunction) {
    try {
      const { token, platform } = req.body || {};
      const userId = req.user?.userId;
      if (!token) {
        return sendResponse({ res, statusCode: 400, success: false, message: 'Push token required' });
      }
      if (!userId) {
        return sendResponse({ res, statusCode: 401, success: false, message: 'Unauthorized' });
      }
      
      await PushTokenRepository.upsertToken(Number(userId), token, platform);
      return sendResponse({ res, message: 'Push token saved successfully' });
    } catch (error) {
      next(error);
    }
  }

  static async removePushToken(req: Request, res: Response, next: NextFunction) {
    try {
      const token = req.body?.token || req.query?.token;
      if (!token) {
        return sendResponse({ res, statusCode: 400, success: false, message: 'Push token required' });
      }
      await PushTokenRepository.removeToken(token as string);
      return sendResponse({ res, message: 'Push token removed successfully' });
    } catch (error) {
      next(error);
    }
  }
}
