import { eq, sql } from 'drizzle-orm';
import { endUserProfiles } from '../database/drizzle/schema.js';
import { EndUserProfile } from '../types/models.js';
import { VerifiedSubscriberProfile } from '../services/bharatradius.service.js';

export class EndUserProfileRepository {
  static async findByUserId(tx: any, userId: string): Promise<EndUserProfile | null> {
    const result = await tx.query.endUserProfiles.findFirst({
      where: eq(endUserProfiles.user_id, parseInt(userId, 10)),
    });
    if (!result) return null;
    return {
      ...result,
      id: String(result.id),
      user_id: String(result.user_id),
    } as EndUserProfile;
  }

  static async upsertForUser(
    tx: any,
    userId: string,
    profile: VerifiedSubscriberProfile
  ): Promise<EndUserProfile> {
    const parsedUserId = parseInt(userId, 10);
    const values = {
      user_id: parsedUserId,
      subscriber_id: profile.subscriber_id,
      tenant_id: profile.tenant_id,
      customer_number: profile.customer_number,
      pppoe_username: profile.pppoe_username,
      alternate_phone: profile.alternate_phone,
      address: profile.address,
      pop_area: profile.pop_area,
      latitude: profile.latitude,
      longitude: profile.longitude,
      plan_name: profile.plan_name,
      plan_expiry: profile.plan_expiry,
      account_status: profile.account_status,
      billing_type: profile.billing_type,
      reseller_id: profile.reseller_id,
      reseller_name: profile.reseller_name,
      nas_name: profile.nas_name,
      static_ip: profile.static_ip,
      mac_binding: profile.mac_binding,
      kyc_status: profile.kyc_status,
      masked_aadhaar: profile.masked_aadhaar,
      masked_pan: profile.masked_pan,
      subscriber_created_at: profile.subscriber_created_at,
      last_synced_at: new Date(),
    };

    const result = await tx
      .insert(endUserProfiles)
      .values(values)
      .onConflictDoUpdate({
        target: endUserProfiles.user_id,
        set: {
          ...values,
          updated_at: sql`NOW()`,
        },
      })
      .returning();

    return {
      ...result[0],
      id: String(result[0].id),
      user_id: String(result[0].user_id),
    } as EndUserProfile;
  }
}
