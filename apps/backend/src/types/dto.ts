import { UserRole, TicketStatus, isCustomerRole } from './enums.js';
export { UserRole, TicketStatus, isCustomerRole };

export type {
  LoginInput as LoginDto,
  PhoneLoginInput as PhoneLoginDto,
  RegisterInput as CreateEmployeeDto,
  RegisterInput as CreateCustomerDto,
  UpdateProfileInput as UpdateProfileDto,
  ChangePasswordInput as ChangePasswordDto,
} from '../middleware/validators/user.validator.js';

export interface JwtPayload {
  userId: string;
  role: UserRole;
  email: string;
  jti?: string;
}

export interface EndUserSummary {
  subscriber_id: string;
  customer_number: string | null;
  pppoe_username: string | null;
  plan_name: string | null;
}

export interface AuthResult {
  user: {
    id: string;
    name: string;
    email: string | null;
    phone?: string | null;
    role: UserRole;
    must_change_password?: boolean;
    profile_image?: string | null;
    is_active?: boolean;
    endUserProfile?: EndUserSummary | null;
  };
  accessToken: string;
  refreshToken: string;
}

export interface EndUserSnapshot {
  online: boolean | null;
  lastSession: {
    startedAt?: string | null;
    endedAt?: string | null;
    durationSeconds?: number | null;
    terminateCause?: string | null;
    ipAddress?: string | null;
  } | null;
  nasStatus: {
    status: 'up' | 'likely_down' | 'unknown';
    since?: string | null;
    nasName?: string | null;
  } | null;
  openIncident: {
    id: string;
    title?: string | null;
    status?: string | null;
    startedAt?: string | null;
    eta?: string | null;
    message?: string | null;
  } | null;
  fetchedAt: string;
}

export interface EndUserPaymentItem {
  id: string;
  type: 'invoice' | 'receipt' | 'recharge' | 'wallet';
  amount: number;
  currency: string;
  status: string | null;
  method: string | null;
  gatewayReference: string | null;
  description: string | null;
  date: string | null;
}

export interface PaginatedResponse<T> {
  data?: T[];
  tickets?: T[]; // Sometimes we use tickets key
  customers?: T[]; // Sometimes we use customers key
  employees?: T[];
  total?: number;
  pagination?: {
    total: number;
    pages: number;
    currentPage: number;
    limit: number;
  };
  page?: number;
  limit?: number;
  totalPages?: number;
}
