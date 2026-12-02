# Samadhan ↔ BharatRadius integration — decisions & API draft (29 Nov 2026)

Status: design agreed in discussion, not built. No code yet. Companion: `claude/drishyam-integration-spec-2026-11-29.md`.

## 1. Context
- Samadhan = existing support product (own ticket engine, outage handling, calls; web + native app). Resellers already use it. It is the single channel between end customers and the ISP, so it receives all customer data BharatRadius holds.
- New: end-customer access. BharatRadius must prove the person is a real subscriber and supply customer data + live context.
- BharatRadius stays system of record for subscribers, NAS, sessions, wallets. Samadhan owns tickets and stores its own copy of the customer profile.

## 2. Decisions
| Area | Decision |
|---|---|
| Ticket engine | Samadhan (unchanged); BharatRadius `tickets` collection (Step 4) not used for this flow |
| Customer channel | Samadhan web + native app |
| Ticket handling | ISP staff always |
| Audience | Own ISP now; API multi-tenant from day one (SaaS later, feature flag in `saas_plans.features`) |
| Customer login | Phone number only (interim, until DLT/SMS OTP approved) |
| Login flow | Samadhan screen → Samadhan server → BharatRadius verify API (service key) |
| After login | **Full profile sent once and stored in Samadhan**; Samadhan runs its own session; BharatRadius called only for live updates and on-demand sensitive fields, not per-login auth |
| Sensitive fields | PPPoE password and KYC files fetched on demand by Samadhan staff, audit-logged, not stored in Samadhan, never shown in the customer app |
| OTP cut-over | When OTP goes live, all phone-only sessions are ended and every customer must re-login with OTP |
| Network | Public HTTPS to br-prod API, service key + Samadhan server IP allow-list |
| Multiple connections per phone | Rare; ignore for v1 (first/primary match; exceptions manual) |
| Reseller link | Optional API (reseller ID mapping + branch-scoped lookup); built, not required; team to decide |
| Staff login | Samadhan's own accounts (unchanged) |
| Staff-only data | Login failures / reject reasons, PPPoE password, KYC files shown to staff only (Samadhan UI rule) |
| Outage source v1 | RADIUS silence; TR-069 (pre-prod) added later — path decided when live |
| Incidents | Shared incident ID with Drishyam; Samadhan links affected customers' tickets and closes them together |
| Webhooks | Router down/up, incidents, subscriber status change, subscriber profile change, payment/recharge done, login-failure burst |
| Delivery | Retry with backoff 24 h + replay API |

## 3. Data flow (owner decision, 29 Nov)
1. Customer enters phone in Samadhan → Samadhan server calls `POST /customers/verify`.
2. On match, BharatRadius returns the **full customer profile**; Samadhan stores it in its own database.
3. Samadhan issues its own session; no BharatRadius call for login after that.
4. Profile kept in sync by webhooks (`subscriber.updated`, `subscriber.status_changed`, `subscriber.deleted`).
5. Live data (online, last session, rejects, outage) fetched on demand via snapshot API, short cache in Samadhan (30–60 s).
6. Sensitive fields (PPPoE password, KYC files) fetched on demand by staff only.
7. Ticket creation freezes a snapshot into the ticket.

### What Samadhan gets
| Item | Delivery |
|---|---|
| Profile: `subscriberId`, `tenantId`, customer number, name, phone, alternate phone, email, address (+ POP/area, lat/lng), plan, expiry, status, billing type, reseller (id + name), NAS name, static IP, MAC binding, created date, KYC status | In profile, stored in Samadhan |
| PPPoE username | In profile, stored |
| PPPoE password | On demand (staff Reveal), audit-logged in BharatRadius, not stored in Samadhan |
| KYC files (Aadhaar card, photo, CAF, address proof) | On demand: signed URL valid 5 min, audit-logged; no file copies in Samadhan |
| Aadhaar / PAN number | Masked only (`XXXX-XXXX-1234`); BharatRadius stores Aadhaar masked (TRD §8.3); full numbers need a UIDAI-compliant vault |
| Payments: invoices, receipts, recharge history, wallet transactions, amounts, method, gateway reference | In profile or on demand |
| Card / bank details | Not available — held by Razorpay, never by BharatRadius |

## 4. Safeguards kept (no extra friction for customers)
- `subscriber.deleted` or phone change → Samadhan ends that customer's session (handles recycled numbers, disconnections).
- Verify API: rate limits per phone, device ID, source IP; same response for found/not found; every verify, profile release, password reveal and KYC URL audit-logged in BharatRadius.
- Sessions marked `assurance: low` so OTP cut-over can end them in one step.
- Samadhan deletes a customer's stored profile when BharatRadius sends `subscriber.deleted` (DPDP erasure).
- Reveal-on-demand for password and KYC: a Samadhan database leak does not expose every customer's internet password and ID documents.
- Risk accepted by owner: until OTP, anyone who knows a customer's phone number can see that customer's profile in Samadhan.

## 5. API draft (`/integrations/v1`)
| Endpoint | Key | Purpose |
|---|---|---|
| `POST /customers/verify` | service | Phone in → full profile + `assurance: low` |
| `GET /customers/:subscriberId` | service | Re-fetch profile (resync) |
| `GET /customers/:subscriberId/snapshot` | service | Live: online, last session + terminate cause, last 5 rejects with reasons, NAS/POP status, open incident |
| `GET /customers/:subscriberId/password` | service, staff actor required | PPPoE password reveal; Samadhan sends staff user id/name for the audit log |
| `GET /customers/:subscriberId/kyc` | service, staff actor required | KYC document list + 5-minute signed URLs |
| `GET /customers/:subscriberId/payments` | service | Invoices, receipts, recharges, wallet transactions |
| `GET /nas/:id/status` | service | `up`, `likely_down`, `unknown` + since |
| `GET /incidents`, `GET /incidents/:id` | service | Shared incidents (with affected subscriber IDs) |
| `GET /resellers/:id` | service (optional) | Reseller link |
| `GET /resellers/:id/subscribers?q=` | service (optional) | Branch-scoped subscriber lookup |
| `GET /events?since=` | service | Replay missed webhook events |

Reserved snapshot fields (empty until TR-069 live): CPE online, Wi-Fi, last inform, optical signal.

## 6. Outbound webhooks
- Events: `nas.down`, `nas.up`, `incident.opened`, `incident.updated`, `incident.resolved`, `subscriber.updated`, `subscriber.status_changed`, `subscriber.deleted`, `payment.captured` / `recharge.completed`, `auth.reject_burst`.
- Source: existing outbox → event publisher shared with Drishyam (payload built from current state; never includes PPPoE password or KYC URLs).
- HMAC-signed, event ID for idempotency, retry with exponential backoff for 24 h, then replay via `GET /events?since=`.

## 7. Router-down detection (RADIUS silence)
- `likely_down`: NAS had open sessions and sent no accounting for ~2 interim intervals (≈12 min at 300 s, configurable).
- `up`: any new packet, especially Accounting-On (reboot).
- `unknown`: NAS with zero open sessions — never reported down.
- Affected customers = sessions open on the NAS at silence start.
- `nas.down` opens a shared incident (Drishyam spec §8). Replaced/augmented by poller health checks and TR-069 later.

## 8. Open
- Reseller ID link: team decision (API built optional).
- TR-069 data path (via BharatRadius vs direct): decide at go-live.
- Login-failure burst threshold (e.g. ≥5 rejects / 10 min per subscriber).
- Silence threshold per NAS size.
- SMS OTP after DLT (O-7) → OTP cut-over (§2); WhatsApp OTP as earlier option.
