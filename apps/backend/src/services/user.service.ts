import crypto from 'crypto';
import argon2 from 'argon2';
import { db } from '../config/database.js';
import { sql } from 'drizzle-orm';
import { UserRepository } from '../repositories/user.repository.js';
import { EmployeeRepository } from '../repositories/employee.repository.js';
import { CustomerRepository } from '../repositories/customer.repository.js';
import { SessionRepository } from '../repositories/session.repository.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { CreateEmployeeDto, CreateCustomerDto, UpdateProfileDto, ChangePasswordDto, UserRole, isCustomerRole, PaginatedResponse } from '../types/dto.js';
import { EndUserProfileRepository } from '../repositories/end-user-profile.repository.js';
import { sendStaffWelcomeEmail, sendCustomerWelcomeEmail } from './email.service.js';
import { disconnectUser } from './socket.service.js';
import { logger } from '../lib/logger.js';
import { env } from '../config/environment.js';
import Fuse from "fuse.js";
import { TranslationFactory } from './translation/translation.factory.js';
import { inMemoryCache } from '../utils/cache.js';

interface SuggestedCustomer {
  samadhanId: number;
  samadhanName: string;
  crmName: string | null;
  score: number;
}


export class UserService {
  static async syncUserTranslations(userId: string, newName: string) {
    try {
      const targetLangs = ['hi']; // As requested, currently only Hindi
      const translatedNames: Record<string, string> = {};
      for (const lang of targetLangs) {
        try {
          translatedNames[lang] = await TranslationFactory.translateSafely(newName, lang);
        } catch (err) {
          logger.error(`[UserService] Failed to translate user name for lang ${lang}:`, err);
        }
      }
      await UserRepository.updateTranslatedNames(db, userId, translatedNames);
    } catch (err) {
      logger.error('[UserService] Failed to sync user translations:', err);
    }
  }

  static async createEmployee(dto: CreateEmployeeDto) {
    const result = await db.transaction(async (tx) => {
      const existingUser = await UserRepository.findByEmail(tx, dto.email);
      if (existingUser) {
        throw new AppError(400, 'User with this email already exists', ErrorCodes.EMAIL_EXISTS);
      }

      const generatedPassword = crypto.randomBytes(8).toString('hex');
      const hashedPassword = await argon2.hash(generatedPassword);

      const user = await UserRepository.create(tx, {
        name: dto.name,
        email: dto.email,
        password: hashedPassword,
        role: dto.role,
        phone: dto.phone,
      });

      const employee = await EmployeeRepository.create(tx, user.id);

      if (dto.role === UserRole.SUPPORT_AGENT && (dto.issueCategories && dto.issueCategories.length > 0)) {
        await EmployeeRepository.replaceCategoriesByName(tx, employee.id, dto.issueCategories || []);
      }

      return { user, employee, generatedPassword };
    });

    sendStaffWelcomeEmail({
      name: result.user.name,
      email: result.user.email,
      password: result.generatedPassword,
      role: result.user.role,
    }).catch(err => logger.error('[EMAIL] Failed to send staff welcome email', err));

    UserService.syncUserTranslations(result.user.id.toString(), dto.name).catch(err => logger.error('[Translation] Failed to sync user translation on creation:', err));

    return { user: result.user, employee: result.employee };
  }

  static async createCustomer(dto: CreateCustomerDto) {
    const result = await db.transaction(async (tx) => {
      const existingUser = await UserRepository.findByEmail(tx, dto.email);
      if (existingUser) {
        throw new AppError(400, 'User with this email already exists', ErrorCodes.EMAIL_EXISTS);
      }

      const generatedPassword = crypto.randomBytes(8).toString('hex');
      const hashedPassword = await argon2.hash(generatedPassword);

      const user = await UserRepository.create(tx, {
        name: dto.name,
        email: dto.email,
        password: hashedPassword,
        role: UserRole.USER,
        phone: dto.phone,
      });

      const customer = await CustomerRepository.create(tx, user.id);

      return { user, customer, generatedPassword };
    });

    sendCustomerWelcomeEmail({
      name: result.user.name,
      email: result.user.email,
      password: result.generatedPassword,
    }).catch(err => logger.error('[EMAIL] Failed to send customer welcome email', err));

    UserService.syncUserTranslations(result.user.id.toString(), dto.name).catch(err => logger.error('[Translation] Failed to sync user translation on creation:', err));

    return { user: result.user, customer: result.customer };
  }

  static async getUserByEmail(email: string) {
    return UserRepository.findByEmail(db, email);
  }

  static async listAllEmployees(page: number, limit: number): Promise<PaginatedResponse<any>> {
    const { employees, total } = await EmployeeRepository.findAllWithCategories(db, page, limit);
    return {
      employees,
      pagination: {
        total,
        pages: Math.ceil(total / limit),
        currentPage: page,
        limit,
      },
    };
  }

  static async listAllAgents() {
    return EmployeeRepository.findAllAgents(db);
  }

  static async listAllCustomers(page: number, limit: number, search?: string): Promise<PaginatedResponse<any>> {
    const { customers, total } = await CustomerRepository.findAll(db, page, limit, search);

    const outstandingMap = await this.getAllOutstandingBalances();
    for (const customer of customers) {
       customer.outstanding = outstandingMap.get(customer.name.trim().toUpperCase()) ?? null;
    }
    
    return {
      customers,
      pagination: {
        total,
        pages: Math.ceil(total / limit),
        currentPage: page,
        limit,
      },
    };
  }

  private static readonly CACHE_TTL = 15 * 60 * 1000; // 15 minutes
  private static outstandingCache: Map<string, number> | null = null;
  private static cacheExpiresAt = 0;
  
  static async getAllOutstandingBalances(): Promise<Map<string, number>> {
    // Return cached data if still valid
    if (this.outstandingCache && Date.now() < this.cacheExpiresAt) {
      return this.outstandingCache;
    }

    if (!env.bahiKhataApiUrl) {
      return this.outstandingCache ?? new Map<string, number>();
    }

    try {
      const response = await fetch(`${env.bahiKhataApiUrl}/all?limit=10000`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.bahiKhataApiKey,
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        logger.warn(`[UserService] Failed to fetch all outstanding balances. HTTP ${response.status}`);
        return this.outstandingCache ?? new Map<string, number>();
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        logger.warn(`[UserService] BahiKhata /all returned non-JSON content-type: ${contentType}`);
        return this.outstandingCache ?? new Map<string, number>();
      }

      const result = await response.json();
      if (!Array.isArray(result?.data)) {
        return this.outstandingCache ?? new Map<string, number>();
      }

      const outstandingMap = new Map<string, number>();
      for (const customer of result.data) {
        if (customer?.companyName && typeof customer?.totalOutstanding === "number") {
          outstandingMap.set(
            customer.companyName.trim().toUpperCase(),
            customer.totalOutstanding
          );
        }
      }

      // Update cache
      this.outstandingCache = outstandingMap;
      this.cacheExpiresAt = Date.now() + this.CACHE_TTL;

      return this.outstandingCache;
    } catch (error: any) {
      logger.warn(`[UserService] Error fetching all outstanding balances: ${error?.message}`, {
        cause: error?.cause,
      });
      // Fallback to stale cache if available, otherwise empty map
      return this.outstandingCache ?? new Map<string, number>();
    }
  }

  static async getOutstandingBalance(customerName: string): Promise<number | null> {
    const trimmedName = customerName?.trim();
    if (!env.bahiKhataApiUrl || !trimmedName) {
      return null;
    }

    try {
      const bahiKhataUrl = `${env.bahiKhataApiUrl}/search?name=${encodeURIComponent(trimmedName.toUpperCase())}`;
      const response = await fetch(bahiKhataUrl, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.bahiKhataApiKey,
        },
        signal: AbortSignal.timeout(5000),
      });

      // BahiKhata returns 404 when no matching customer is found
      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        logger.warn(`[UserService] BahiKhata search returned status ${response.status} for "${trimmedName}"`);
        return null;
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        logger.warn(`[UserService] BahiKhata search returned non-JSON content-type: ${contentType}`);
        return null;
      }

      const outstandingBalance = await response.json();
      if (outstandingBalance?.matchFound && typeof outstandingBalance?.data?.totalOutstanding === "number") {
        return outstandingBalance.data.totalOutstanding;
      }
      return null;
    } catch (error: any) {
      logger.warn(`[UserService] Failed to fetch outstanding balance for "${customerName}": ${error?.message}`, {
        cause: error?.cause,
      });
      return null;
    }
  }


  private static cache: SuggestedCustomer[] | null = null;
  private static cacheExpiry = 0;
  
  private static readonly CACHE_TIME = 15 * 60 * 1000; // 15 minutes
  static async listAllNotLinkedCustomers(): Promise<SuggestedCustomer[]> {
    
    if (this.cache && Date.now() < this.cacheExpiry) return this.cache;
    
    const [samadhanCustomers, crmRes] = await Promise.all([
      CustomerRepository.customerList(db),
      fetch(`${env.crmApiUrl}/customers?limit=10000`, {
        headers: { "x-api-key": env.crmApiKey }
      }),
    ]);
  
    if (!crmRes.ok) throw new Error("Unable to fetch CRM customers");
    
    const crmData = await crmRes.json();
  
    type CrmCustomer = {
      id: string;
      name: string;
    };
  
    const crmCustomers: CrmCustomer[] = crmData.customers;
  
    const fuse = new Fuse<CrmCustomer>(crmCustomers, {
      keys: ["name"],
      includeScore: true,
      threshold: 0.35,
      ignoreLocation: true,
      findAllMatches: true,
      minMatchCharLength: 3,
      isCaseSensitive: false,
    });
  
    const crmMap = new Map<string, CrmCustomer>();
    for (const crm of crmCustomers) {
      crmMap.set(crm.name.trim().toUpperCase(), crm);
    }

    const unmatchedCustomers = [...samadhanCustomers.customers];
    const result: SuggestedCustomer[] = [];

    // PASS 1 - Exact Matches
    for (let i = unmatchedCustomers.length - 1; i >= 0; i--) {
      const customer = unmatchedCustomers[i];
      const key = customer.name.trim().toUpperCase();
  
      const exact = crmMap.get(key);
  
      if (!exact) continue;
  
      crmMap.delete(key);
      fuse.remove(doc => doc.id === exact.id);
  
      // Remove exact matches from second pass
      unmatchedCustomers.splice(i, 1);
    }
    
    unmatchedCustomers.sort(
      (a, b) => b.name.trim().length - a.name.trim().length
    );

    // PASS 2 - Fuzzy Matches  
    for (const customer of unmatchedCustomers) {
      let crmName: string | null = null;
      let score = 0;
      
      const search = fuse.search(customer.name, { limit: 1 });
      
      if (search.length > 0) {
        const matched = search[0].item;
        score = Math.round((1 - (search[0].score ?? 1)) * 100);
  
        if (score >= 50) {
          crmName = matched.name;
  
          crmMap.delete(matched.name.trim().toUpperCase());
          fuse.remove(doc => doc.id === matched.id);
        }
      }
  
      result.push({
        samadhanId: customer.id,
        samadhanName: customer.name,
        crmName,
        score,
      });
    }
  
    result.sort((a, b) => b.score - a.score);
  
    this.cache = result;
    this.cacheExpiry = Date.now() + this.CACHE_TIME;
  
    return result;
  }


  
  private static readonly CRM_CONNECTIONS_CACHE_TTL_SECONDS = 300; // 5 minutes
  private static readonly CRM_CONNECTIONS_MISS_TTL_SECONDS = 60; // 1 minute

  static async getCustomerConnectionsFromCrm(userName: string): Promise<{ crmFound: boolean, connections: any[] }> {
    const searchName = userName?.trim().toUpperCase();
    if (!searchName || !env.crmNewApiUrl) {
      return { crmFound: false, connections: [] };
    }

    // Per-process in-memory cache; move to redisConnection if horizontally scaled across multiple replicas.
    const cacheKey = `crm-connections:${searchName}`;
    const cached = inMemoryCache.get<{ crmFound: boolean; connections: any[] }>(cacheKey);
    if (cached) {
      return cached;
    }

    const searchUrl = `${env.crmNewApiUrl}?search=${encodeURIComponent(searchName)}`;
    const searchRes = await fetch(searchUrl, {
      headers: { 'x-api-key': env.crmApiKey },
      signal: AbortSignal.timeout(5000),
    });

    let connData: any;
    const textData = await searchRes.text();
    try {
      connData = JSON.parse(textData);
    } catch (e) {
      // Ignore JSON parse errors
    }

    if (!searchRes.ok) {
      if (searchRes.status === 404 && connData && connData.success === false && typeof connData.message === 'string' && connData.message.toLowerCase().includes('customer not found')) {
        const miss = { crmFound: false, connections: [] };
        inMemoryCache.set(cacheKey, miss, this.CRM_CONNECTIONS_MISS_TTL_SECONDS);
        return miss;
      }
      
      throw new Error(`CRM API error: ${searchRes.status} - ${connData?.message || searchRes.statusText}`);
    }

    let connections: any[] = [];
    if (connData && connData.success && Array.isArray(connData.connections)) {
      connections = connData.connections.map((c: any) => ({
        id: c.crmConnectionId || c._id,
        fabCircuitId: c.fabCircuitId,
        opportunityId: c.opportunityId,
        serviceType: c.serviceType || 'N/A',
        bandwidth: c.bandwidth || 'N/A',
        aEndBtsId: c.technicalDetails?.aEnd?.btsId || 'N/A',
        bEndBtsId: c.technicalDetails?.bEnd?.btsId || 'N/A'
      }));
    }

    const result = { crmFound: true, connections };
    inMemoryCache.set(cacheKey, result, this.CRM_CONNECTIONS_CACHE_TTL_SECONDS);
    return result;
  }


  static async updateEmployee(employeeRowId: string, dto: any) {
    return db.transaction(async (tx) => {
      const empInfo = await EmployeeRepository.findByRowId(tx, employeeRowId);
      if (!empInfo) throw new AppError(404, 'Employee not found', ErrorCodes.EMPLOYEE_NOT_FOUND);

      const userId = empInfo.user_id;

      if (dto.name || dto.email || dto.phone) {
        if (dto.email) {
          const userCheck = await UserRepository.findByEmail(tx, dto.email);
          if (userCheck && userCheck.id !== userId) {
            throw new AppError(400, 'Email already in use', ErrorCodes.EMAIL_EXISTS);
          }
        }
        await UserRepository.update(tx, userId, dto);
      }

      if (dto.issueCategories !== undefined) {
        await EmployeeRepository.replaceCategoriesByName(tx, employeeRowId, dto.issueCategories);
      }

      if (dto.name) {
        UserService.syncUserTranslations(userId, dto.name).catch(err => logger.error(err));
      }

      return UserRepository.findById(tx, userId);
    });
  }

  static async deleteEmployee(employeeRowId: string) {
    return db.transaction(async (tx) => {
      const empInfo = await EmployeeRepository.findByRowId(tx, employeeRowId);
      if (!empInfo) throw new AppError(404, 'Employee not found', ErrorCodes.EMPLOYEE_NOT_FOUND);
      
      await UserRepository.deleteById(tx, empInfo.user_id);
      disconnectUser(empInfo.user_id);
    });
  }

  static async updateCustomer(customerRowId: string, dto: any) {
    return db.transaction(async (tx) => {
      const custInfo = await CustomerRepository.findByRowId(tx, customerRowId);
      if (!custInfo) throw new AppError(404, 'Customer not found', ErrorCodes.CUSTOMER_NOT_FOUND);

      const userId = custInfo.user_id;

      const previousUser = dto.name ? await UserRepository.findById(tx, userId) : null;

      if (dto.name || dto.email || dto.phone) {
        if (dto.email) {
          const userCheck = await UserRepository.findByEmail(tx, dto.email);
          if (userCheck && userCheck.id !== userId) {
            throw new AppError(400, 'Email already in use', ErrorCodes.EMAIL_EXISTS);
          }
        }
        await UserRepository.update(tx, userId, dto);
      }

      if (dto.name) {
        if (previousUser?.name) {
          inMemoryCache.delete(`crm-connections:${previousUser.name.trim().toUpperCase()}`);
        }
        inMemoryCache.delete(`crm-connections:${dto.name.trim().toUpperCase()}`);
        UserService.syncUserTranslations(userId, dto.name).catch(err => logger.error(err));
      }

      return UserRepository.findById(tx, userId);
    });
  }

  static async updateCustomerStatus(customerRowId: string, isActive: boolean) {
    return db.transaction(async (tx) => {
      const custInfo = await CustomerRepository.findByRowId(tx, customerRowId);
      if (!custInfo) throw new AppError(404, 'Customer not found', ErrorCodes.CUSTOMER_NOT_FOUND);

      const userId = custInfo.user_id;
      const updatedUser = await UserRepository.update(tx, userId, { is_active: isActive });

      if (!isActive) {
        await SessionRepository.revokeAllByUserId(tx, userId);
        disconnectUser(userId);
      }

      return {
        customer_row_id: parseInt(customerRowId, 10),
        user_id: userId,
        is_active: updatedUser?.is_active ?? isActive,
      };
    });
  }

  static async deleteCustomer(customerRowId: string) {
    return db.transaction(async (tx) => {
      const custInfo = await CustomerRepository.findByRowId(tx, customerRowId);
      if (!custInfo) throw new AppError(404, 'Customer not found', ErrorCodes.CUSTOMER_NOT_FOUND);
      
      await UserRepository.deleteById(tx, custInfo.user_id);
      disconnectUser(custInfo.user_id);
    });
  }

  static async getCustomerUserByRowId(customerRowId: string) {
    return db.transaction(async (tx) => {
      const custInfo = await CustomerRepository.findByRowId(tx, customerRowId);
      if (!custInfo) return null;
      return UserRepository.findById(tx, custInfo.user_id);
    });
  }

  static async updatePassword(userId: string, dto: ChangePasswordDto) {
    return db.transaction(async (tx) => {
      const user = await UserRepository.findById(tx, userId);
      if (!user) throw new AppError(404, 'User not found', ErrorCodes.USER_NOT_FOUND);
      
      const userWithPass = await tx.execute(sql`SELECT password FROM users WHERE id = ${userId}`);

      if (!user.must_change_password) {
        if (!dto.currentPassword) {
          throw new AppError(400, 'Current password is required', ErrorCodes.VALIDATION_ERROR);
        }
        const validPassword = await argon2.verify(userWithPass.rows[0].password as string, dto.currentPassword);
        if (!validPassword) {
          throw new AppError(401, 'Invalid current password', ErrorCodes.INVALID_CREDENTIALS);
        }
      }

      const hashedPassword = await argon2.hash(dto.newPassword || '');
      await UserRepository.updatePassword(tx, userId, hashedPassword);
      await UserRepository.clearMustChangePassword(tx, userId);

      // Invalidate other sessions
      await tx.execute(sql`UPDATE sessions SET revoked = TRUE, revoked_at = NOW() WHERE user_id = ${userId}`);
      disconnectUser(userId);
    });
  }

  static async updateUserProfile(userId: string, dto: UpdateProfileDto) {
    return db.transaction(async (tx) => {
      if (dto.email) {
        const userCheck = await UserRepository.findByEmail(tx, dto.email);
        if (userCheck && userCheck.id !== userId) {
          throw new AppError(400, 'Email already in use', ErrorCodes.EMAIL_EXISTS);
        }
      }

      await UserRepository.update(tx, userId, dto);

      if (dto.name) {
        UserService.syncUserTranslations(userId, dto.name).catch(err => logger.error(err));
      }

      return UserRepository.findById(tx, userId);
    });
  }

  static async getCurrentUserDetails(userId: string) {
    const tx = db;
    try {
      const user = await UserRepository.findById(tx, userId);
      if (!user) throw new AppError(404, 'User not found', ErrorCodes.USER_NOT_FOUND);

      let employeeCategories = [];
      let relatedId = null;
      let endUserProfile = null;

      if (isCustomerRole(user.role)) {
        const cust = await CustomerRepository.findByUserId(tx, userId);
        relatedId = cust?.id;
        if (user.role === UserRole.END_USER) {
          const profile = await EndUserProfileRepository.findByUserId(tx, userId);
          if (profile) {
            endUserProfile = {
              subscriber_id: profile.subscriber_id,
              customer_number: profile.customer_number,
              pppoe_username: profile.pppoe_username,
              plan_name: profile.plan_name,
            };
          }
        }
      } else {
        const emp = await EmployeeRepository.findByUserId(tx, userId);
        relatedId = emp?.id;

        if (user.role === UserRole.SUPPORT_AGENT && emp) {
          const catRes = await tx.execute(
            sql`SELECT ic.name FROM employee_issue_categories eic 
             JOIN issue_categories ic ON eic.issue_category_id = ic.id 
             WHERE eic.employee_id = ${emp.id}`
          );
          employeeCategories = catRes.rows.map(row => row.name);
        }
      }

      return {
        ...user,
        relatedId,
        issueCategories: employeeCategories,
        ...(endUserProfile ? { endUserProfile } : {}),
      };
    } finally {
      // client.release();
    }
  }
}
