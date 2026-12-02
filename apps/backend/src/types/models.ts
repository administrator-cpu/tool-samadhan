import { UserRole, TicketStatus, TicketEventType } from './enums.js';

export interface User {
  id: string; // BIGINT is returned as string by node-postgres
  name: string;
  email: string | null;
  phone: string | null;
  password?: string | null;
  role: UserRole;
  profile_image?: string | null;
  is_active?: boolean;
  must_change_password?: boolean;
  translated_names?: Record<string, string>;
  created_at?: Date;
  updated_at?: Date;
}

export interface EndUserProfile {
  id: string;
  user_id: string;
  subscriber_id: string;
  tenant_id: string | null;
  customer_number: string | null;
  pppoe_username: string | null;
  alternate_phone: string | null;
  address: string | null;
  pop_area: string | null;
  latitude: string | null;
  longitude: string | null;
  plan_name: string | null;
  plan_expiry: Date | null;
  account_status: string | null;
  billing_type: string | null;
  reseller_id: string | null;
  reseller_name: string | null;
  nas_name: string | null;
  static_ip: string | null;
  mac_binding: string | null;
  kyc_status: string | null;
  masked_aadhaar: string | null;
  masked_pan: string | null;
  subscriber_created_at: Date | null;
  last_synced_at: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export interface Employee {
  id: string;
  user_id: string;
  employee_id: string;
  joined_at: Date;
}

export interface Customer {
  id: string;
  user_id: string;
  customer_id: string;
  joined_at: Date;
}

export interface IssueCategory {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Ticket {
  id: string;
  ticket_no: string;
  customer_id: string;
  created_by_user_id: string | null;
  current_assigned_employee_id: string | null;
  primary_issue_category_id: string | null;
  status: TicketStatus;
  created_at: Date;
  updated_at: Date;
  resolved_at: Date | null;
  closed_at: Date | null;
  circuit_description: string | null;
  problem_side: string | null;
  telco_sr_number: string | null;
  rca: string | null;
  rating: number | null;
  rating_feedback: string | null;
  allow_customer_reply: boolean;
}

export interface TicketEvent {
  id: string;
  ticket_id: string;
  actor_user_id: string | null;
  event_type: TicketEventType | string;
  message: string | null;
  metadata: Record<string, any>;
  visible_to_customer: boolean;
  created_at: Date;
  icon?: string;
  title_translations?: Record<string, string>;
}

export interface Session {
  id: string;
  user_id: string;
  token_hash: string;
  jti: string;
  user_agent: string | null;
  ip_address: string | null;
  expires_at: Date;
  revoked: boolean;
  revoked_at: Date | null;
  last_used_at: Date | null;
  created_at: Date;
}

export interface PasswordResetOtp {
  id: number;
  user_id: string;
  otp_code: string;
  expires_at: Date;
  created_at: Date;
}

export interface AutomatedEmailLog {
  id: string;
  ticket_id: string;
  email_type: string;
  sent_at: Date;
}
