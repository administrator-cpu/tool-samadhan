export const SUPPORT_PHONE_CONFIG = {
  /** Flip to `true` once `businessNumber` is updated to the real support number. */
  enabled: false,
  /** Replace with the real business helpline number before enabling. */
  businessNumber: "1800-120-5544",
  hours: "8 AM – 10 PM daily",
} as const;

export const BILLING_CONFIG = {
  /** Flip to `true` to re-enable the Bills & Recharge page and dashboard billing widgets. */
  enabled: false,
} as const;
