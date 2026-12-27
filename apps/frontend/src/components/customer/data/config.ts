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

export interface ResellerAd {
  id: string;
  badge?: string;
  title: string;
  subtitle?: string;
  /** Desktop wide banner (recommended 1200×360, 10:3 ratio; shown >= 1024px). */
  imageUrl?: string;
  /** Mobile & tablet banner (recommended 800×450, 16:9 ratio; shown < 1024px). */
  mobileImageUrl?: string;
  ctaLabel: string;
  ctaHref: string;
  expiresAt?: string;
}

export const RESELLER_ADS_CONFIG = {
  /** Flip to `false` to hide the promotional offer banner on Home. */
  enabled: true,
  /** Demo offer shown until the backend serves live promotional banners in `overview`. */
  demoAds: [
    {
      id: "demo-reseller-offer-1",
      title: "Pay for 5 Months, Get 1 Month Free — Upgrade to 100 Mbps Unlimited Fiber",
      subtitle: "Upgrade to 100 Mbps Unlimited Fiber with zero extra installation charges.",
      imageUrl: "/banners/upgrade-offer.svg",
      mobileImageUrl: "/banners/upgrade-offer-mobile.svg",
      ctaLabel: "Upgrade Now →",
      ctaHref: "/customer/help/new?topic=bill-recharge",
    },
  ] as ResellerAd[],
} as const;
