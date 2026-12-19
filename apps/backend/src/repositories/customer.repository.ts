import { db } from '../config/database.js';
import { customers, users } from '../database/drizzle/schema.js';
import { eq, ilike, or, desc, count } from 'drizzle-orm';
import { Customer } from '../types/models.js';

export interface CustomerTicketContext {
  customerId: string | null;
  customerCode: string | null;
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  isActive: boolean;
}

export class CustomerRepository {
  
  static async create(tx: any, userId: string): Promise<Customer> {
    const result = await tx.insert(customers)
      .values({ user_id: parseInt(userId, 10) })
      .returning({ id: customers.id, customer_id: customers.customer_id, joined_at: customers.joined_at });
    
    return {
      ...result[0],
      id: String(result[0].id),
      user_id: userId,
      joined_at: result[0].joined_at
    } as Customer;
  }

  static async findByName(tx: any, name: string): Promise<Customer | null> {
    const result = await tx.select({
      id: customers.id,
      user_id: customers.user_id,
      customer_id: customers.customer_id,
      joined_at: customers.joined_at
    })
    .from(customers)
    .innerJoin(users, eq(customers.user_id, users.id))
    .where(ilike(users.name, name))
    .limit(1);

    if (result.length === 0) return null;
    return {
      ...result[0],
      id: String(result[0].id),
      user_id: String(result[0].user_id)
    } as Customer;
  }

  static async findByUserId(tx: any, userId: string): Promise<Customer | null> {
    const result = await tx.query.customers.findFirst({
      where: eq(customers.user_id, parseInt(userId, 10))
    });
    
    if (!result) return null;
    return {
      ...result,
      id: String(result.id),
      user_id: String(result.user_id)
    } as Customer;
  }

  static async findByRowId(tx: any, customerRowId: string): Promise<{ user_id: string } | null> {
    const id = parseInt(customerRowId, 10);
    if (isNaN(id)) return null;

    const result = await tx.query.customers.findFirst({
      where: eq(customers.id, id),
      columns: { user_id: true }
    });
    
    if (!result) return null;
    return { user_id: String(result.user_id) };
  }

  /**
   * Resolves customer + user context in a single joined query for ticket creation,
   * avoiding separate user/customer round trips and post-insert contact joins.
   */
  static async findTicketContext(
    tx: any,
    lookup: { userId?: string; customerRowId?: string; email?: string }
  ): Promise<CustomerTicketContext | null> {
    let rows: any[] = [];

    if (lookup.customerRowId !== undefined) {
      const id = parseInt(lookup.customerRowId, 10);
      if (isNaN(id)) return null;
      rows = await tx
        .select({
          customerId: customers.id,
          customerCode: customers.customer_id,
          userId: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          isActive: users.is_active,
        })
        .from(customers)
        .innerJoin(users, eq(customers.user_id, users.id))
        .where(eq(customers.id, id))
        .limit(1);
    } else if (lookup.userId !== undefined) {
      const id = parseInt(lookup.userId, 10);
      if (isNaN(id)) return null;
      rows = await tx
        .select({
          customerId: customers.id,
          customerCode: customers.customer_id,
          userId: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          isActive: users.is_active,
        })
        .from(users)
        .leftJoin(customers, eq(customers.user_id, users.id))
        .where(eq(users.id, id))
        .limit(1);
    } else if (lookup.email !== undefined) {
      const normalizedEmail = lookup.email.trim();
      if (!normalizedEmail) return null;
      rows = await tx
        .select({
          customerId: customers.id,
          customerCode: customers.customer_id,
          userId: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          isActive: users.is_active,
        })
        .from(users)
        .leftJoin(customers, eq(customers.user_id, users.id))
        .where(eq(users.email, normalizedEmail))
        .limit(1);
    }

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      customerId: row.customerId != null ? String(row.customerId) : null,
      customerCode: row.customerCode ?? null,
      userId: String(row.userId),
      name: row.name,
      email: row.email ?? null,
      phone: row.phone ?? null,
      role: row.role,
      isActive: row.isActive !== false,
    };
  }

  static async findAll(tx: any, page: number = 1, limit: number = 10, search?: string): Promise<{ customers: any[]; total: number }> {
    const offset = (page - 1) * limit;

    const conditions = [];
    if (search) {
      const normalizedSearch = search.trim().replace(/\s+/g, ' ');
      if (normalizedSearch) {
        const q = `%${normalizedSearch}%`;
        conditions.push(
          or(
            ilike(users.name, q),
            ilike(users.email, q),
            ilike(users.phone, q),
            ilike(customers.customer_id, q)
          )
        );
      }
    }

    const whereClause = conditions.length > 0 ? conditions[0] : undefined;

    // Count
    const countRes = await tx
      .select({ value: count() })
      .from(customers)
      .innerJoin(users, eq(customers.user_id, users.id))
      .where(whereClause);
      
    const total = countRes[0].value;

    // Data
    const dataRes = await tx
      .select({
        customer_row_id: customers.id,
        customer_id: customers.customer_id,
        joined_at: customers.joined_at,
        user_id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        role: users.role,
        profile_image: users.profile_image,
        is_active: users.is_active,
      })
      .from(customers)
      .innerJoin(users, eq(customers.user_id, users.id))
      .where(whereClause)
      .orderBy(desc(customers.joined_at))
      .limit(limit)
      .offset(offset);

    return { customers: dataRes, total };
  }


  static async customerList(tx: any): Promise<{  customers: { id: number; name: string }[] }> {
    const dataRes = await tx
      .select({
        id: customers.id,
        name: users.name,
      })
      .from(customers)
      .innerJoin(users, eq(customers.user_id, users.id));
  
    return {  customers: dataRes };
  }
  
}
