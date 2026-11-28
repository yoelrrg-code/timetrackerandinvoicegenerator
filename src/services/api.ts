import { Platform } from 'react-native';

const DEV_FALLBACK_URL = 'http://localhost:3000/api/mobile';
const ENV_API_URL = process.env.EXPO_PUBLIC_API_URL;

/**
 * Release builds must point at an https API. The error is reported at module
 * load and thrown on the first request instead of crashing on import.
 */
const BASE_URL_ERROR: string | null =
  !__DEV__ && (!ENV_API_URL || !ENV_API_URL.startsWith('https://'))
    ? 'EXPO_PUBLIC_API_URL must be set to an https:// URL in release builds.'
    : null;

if (BASE_URL_ERROR) console.error(BASE_URL_ERROR);

export const BASE_URL = ENV_API_URL || (__DEV__ ? DEV_FALLBACK_URL : '');

/** Throws when the API URL is misconfigured for this build. */
export function assertApiConfigured(): void {
  if (BASE_URL_ERROR) throw new Error(BASE_URL_ERROR);
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

let getAccessTokenFn: (() => Promise<string | null>) | null = null;
let getRefreshTokenFn: (() => Promise<string | null>) | null = null;
let setTokensFn: ((access: string, refresh: string) => Promise<void>) | null = null;
let clearTokensFn: (() => Promise<void>) | null = null;

export function configureApiAuth(handlers: {
  getAccessToken: () => Promise<string | null>;
  getRefreshToken: () => Promise<string | null>;
  setTokens: (access: string, refresh: string) => Promise<void>;
  clearTokens: () => Promise<void>;
}) {
  getAccessTokenFn = handlers.getAccessToken;
  getRefreshTokenFn = handlers.getRefreshToken;
  setTokensFn = handlers.setTokens;
  clearTokensFn = handlers.clearTokens;
}

let onSessionExpiredFn: (() => void) | null = null;

/**
 * Registers a callback invoked when the session can no longer be refreshed
 * (tokens are cleared before it is called). Pass null to unregister.
 */
export function setOnSessionExpired(cb: (() => void) | null) {
  onSessionExpiredFn = cb;
}

async function expireSession(): Promise<void> {
  if (clearTokensFn) await clearTokensFn();
  onSessionExpiredFn?.();
}

// ─── Token refresh (single-flight) ────────────────────────────────────────────

let refreshInFlight: Promise<string | null> | null = null;

async function performRefresh(): Promise<string | null> {
  const refreshToken = getRefreshTokenFn ? await getRefreshTokenFn() : null;
  if (!refreshToken) {
    await expireSession();
    return null;
  }

  assertApiConfigured();
  // Network errors propagate: being offline must not sign the user out.
  const res = await fetch(`${BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  // Only 401 means the refresh token itself was rejected. Other errors
  // (400/403/5xx) throw without clearing the stored tokens.
  if (res.status === 401) {
    await expireSession();
    return null;
  }
  if (!res.ok) {
    throw new ApiError(res.status, `Token refresh failed (HTTP ${res.status})`);
  }

  const data: { accessToken?: string; refreshToken?: string } = await res.json();
  if (!data.accessToken) {
    await expireSession();
    return null;
  }

  // Persist the rotated refresh token when the server returns one.
  if (setTokensFn) {
    await setTokensFn(data.accessToken, data.refreshToken ?? refreshToken);
  }
  return data.accessToken;
}

/**
 * Exchanges the stored refresh token for a new access token.
 * Concurrent callers share one in-flight request. Resolves to null (after
 * clearing tokens and notifying the session-expired callback) when the
 * session cannot be refreshed.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function apiFetch(path: string, options: RequestInit = {}, isRetry = false): Promise<Response> {
  assertApiConfigured();
  const token = getAccessTokenFn ? await getAccessTokenFn() : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  if (response.status === 401 && !isRetry) {
    // If another request already refreshed while this one was in flight,
    // retry with the newer token instead of refreshing again.
    const currentToken = getAccessTokenFn ? await getAccessTokenFn() : null;
    const newAccessToken =
      currentToken && currentToken !== token ? currentToken : await refreshAccessToken();

    if (!newAccessToken) {
      throw new ApiError(401, 'Session expired. Please sign in again.');
    }

    return apiFetch(path, options, true);
  }

  if (response.status === 401 && isRetry) {
    // Still rejected with a freshly refreshed token: the session is unusable.
    await expireSession();
    throw new ApiError(401, 'Session expired. Please sign in again.');
  }

  return response;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const errData = await res.json();
      if (errData.error) msg = errData.error;
    } catch {
      // fallback
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

// ─── Workspace & Auth ─────────────────────────────────────────────────────────

export interface Workspace {
  id: string;
  name: string;
  user_role: 'owner' | 'admin' | 'member';
}

export function getWorkspaces(): Promise<Workspace[]> {
  return apiFetch('/workspaces').then((r) => handleResponse<Workspace[]>(r));
}

export interface CurrentUser {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
}

/**
 * Fetches the signed-in user. Resolves to null when the backend does not
 * expose /me yet (404), so older deployments keep working.
 */
export async function getMe(): Promise<CurrentUser | null> {
  const res = await apiFetch('/me');
  if (res.status === 404) return null;
  const data = await handleResponse<{ user: CurrentUser }>(res);
  return data.user;
}

// ─── Projects ────────────────────────────────────────────────────────────────

export interface Project {
  id: string;
  group_id: string;
  name: string;
  hourly_rate: number;
  currency: string;
  client_id: string | null;
  client_name?: string | null;
  is_billable?: boolean;
  created_at: string;
}


export function getProjects(groupId: string): Promise<Project[]> {
  return apiFetch(`/projects?groupId=${encodeURIComponent(groupId)}`).then((r) =>
    handleResponse<Project[]>(r)
  );
}

export function createProject(data: {
  groupId: string;
  name: string;
  hourlyRate?: number;
  currency?: string;
  clientId?: string | null;
  isBillable?: boolean;
}): Promise<Project> {
  return apiFetch('/projects', {
    method: 'POST',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<Project>(r));
}

export function updateProject(
  id: string,
  data: {
    groupId: string;
    name?: string;
    hourlyRate?: number;
    currency?: string;
    clientId?: string | null;
    isBillable?: boolean;
  }
): Promise<Project> {
  return apiFetch(`/projects?id=${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<Project>(r));
}


export function deleteProject(id: string, groupId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/projects?id=${encodeURIComponent(id)}&groupId=${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
  }).then((r) => handleResponse<{ ok: boolean }>(r));
}

// ─── Clients ─────────────────────────────────────────────────────────────────

export interface Client {
  id: string;
  group_id: string;
  name: string;
  email: string | null;
  address: string | null;
  tax_id: string | null;
  currency: string;
}

export function getClients(groupId: string): Promise<Client[]> {
  return apiFetch(`/clients?groupId=${encodeURIComponent(groupId)}`).then((r) =>
    handleResponse<Client[]>(r)
  );
}

export function createClient(data: {
  groupId: string;
  name: string;
  email?: string | null;
  address?: string | null;
  taxId?: string | null;
  currency?: string;
}): Promise<Client> {
  return apiFetch('/clients', {
    method: 'POST',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<Client>(r));
}

export function updateClient(
  id: string,
  data: {
    groupId: string;
    name?: string;
    email?: string | null;
    address?: string | null;
    taxId?: string | null;
    currency?: string;
  }
): Promise<Client> {
  return apiFetch(`/clients?id=${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<Client>(r));
}

export function deleteClient(id: string, groupId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/clients?id=${encodeURIComponent(id)}&groupId=${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
  }).then((r) => handleResponse<{ ok: boolean }>(r));
}

// ─── Tags ─────────────────────────────────────────────────────────────────────

export interface Tag {
  id: string;
  group_id: string;
  name: string;
  color: string;
}

export function getTags(groupId: string): Promise<Tag[]> {
  return apiFetch(`/tags?groupId=${encodeURIComponent(groupId)}`).then((r) => handleResponse<Tag[]>(r));
}

// ─── Time Entries ─────────────────────────────────────────────────────────────

export interface TimeEntry {
  id: string;
  group_id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  description: string | null;
  start_time: string;
  end_time: string | null;
  entry_date: string;
  is_billable: boolean;
  tags: Tag[];
  project?: Project;
}

export function getTimeEntries(groupId: string, limit = 100): Promise<TimeEntry[]> {
  return apiFetch(`/time-entries?groupId=${encodeURIComponent(groupId)}&limit=${limit}`).then((r) =>
    handleResponse<TimeEntry[]>(r)
  );
}

export function createTimeEntry(data: {
  groupId: string;
  title: string;
  projectId?: string | null;
  entryDate: string;
  startTime: string;
  endTime?: string | null;
  isBillable?: boolean;
  description?: string | null;
}): Promise<TimeEntry> {
  return apiFetch('/time-entries', {
    method: 'POST',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<TimeEntry>(r));
}

export function updateTimeEntry(
  id: string,
  data: {
    groupId: string;
    title?: string;
    projectId?: string | null;
    entryDate?: string;
    startTime?: string;
    endTime?: string | null;
    isBillable?: boolean;
    description?: string | null;
    tagIds?: string[];
  }
): Promise<{ ok: boolean }> {
  return apiFetch(`/time-entries/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<{ ok: boolean }>(r));
}

export function deleteTimeEntry(id: string, groupId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/time-entries/${id}?groupId=${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
  }).then((r) => handleResponse<{ ok: boolean }>(r));
}

// ─── Invoices ─────────────────────────────────────────────────────────────────

export interface Invoice {
  id: string;
  group_id: string;
  project_id: string | null;
  invoice_number: string;
  client_name: string;
  client_email: string | null;
  issue_date: string;
  due_date: string | null;
  total_amount: number;
  currency: 'USD' | 'EUR';
  status: 'draft' | 'sent' | 'paid' | 'cancelled';
  line_items: Array<{
    description: string;
    hours: number;
    rate: number;
    amount: number;
  }>;
  notes: string | null;
  project_name?: string;
}

export function getInvoices(groupId: string): Promise<Invoice[]> {
  return apiFetch(`/invoices?groupId=${encodeURIComponent(groupId)}`).then((r) =>
    handleResponse<Invoice[]>(r)
  );
}

/**
 * Creates an invoice. Wire format: `totalAmount` and line item `rate`/`amount`
 * are decimal major units (e.g. 12.5 = 12.50), not cents. Callers compute in
 * cents (see utils/money) and convert at this boundary.
 *
 * SECURITY: the client-sent totals are a convenience only. The server MUST
 * recompute line amounts and the invoice total from hours and rate and must
 * never trust `totalAmount` or line item `amount` from the client.
 */
export function createInvoice(data: {
  groupId: string;
  projectId?: string | null;
  invoiceNumber: string;
  clientName: string;
  clientEmail?: string | null;
  issueDate: string;
  dueDate?: string | null;
  totalAmount: number;
  currency?: 'USD' | 'EUR';
  lineItems?: Invoice['line_items'];
  notes?: string | null;
}): Promise<Invoice> {
  return apiFetch('/invoices', {
    method: 'POST',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<Invoice>(r));
}

export function updateInvoiceStatus(
  id: string,
  groupId: string,
  status: Invoice['status']
): Promise<Invoice> {
  return apiFetch('/invoices', {
    method: 'PATCH',
    body: JSON.stringify({ id, groupId, status }),
  }).then((r) => handleResponse<Invoice>(r));
}

export function deleteInvoice(id: string, groupId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/invoices?id=${encodeURIComponent(id)}&groupId=${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
  }).then((r) => handleResponse<{ ok: boolean }>(r));
}

export function sendInvoiceEmail(groupId: string, invoiceId: string): Promise<{ success: boolean }> {
  return apiFetch('/invoices/send-email', {
    method: 'POST',
    body: JSON.stringify({ groupId, invoiceId }),
  }).then((r) => handleResponse<{ success: boolean }>(r));
}

// ─── Settings & Team ──────────────────────────────────────────────────────────

export interface CompanySettings {
  id: string;
  group_id: string;
  company_name: string;
  address: string | null;
  tax_id: string | null;
  logo_url: string | null;
  default_currency: 'USD' | 'EUR';
  invoice_notes: string | null;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string | null;
  email: string;
  role: 'owner' | 'admin' | 'member';
  status: 'invited' | 'active';
  created_at: string;
  user?: { id: string; name: string; email: string; image: string | null } | null;
}

export interface SettingsData {
  companySettings: CompanySettings | null;
  members: GroupMember[];
}

export function getSettings(groupId: string): Promise<SettingsData> {
  return apiFetch(`/settings?groupId=${encodeURIComponent(groupId)}`).then((r) =>
    handleResponse<SettingsData>(r)
  );
}

export function updateCompanySettings(data: {
  groupId: string;
  companyName: string;
  address?: string | null;
  taxId?: string | null;
  defaultCurrency?: 'USD' | 'EUR';
  invoiceNotes?: string | null;
}): Promise<CompanySettings> {
  return apiFetch('/settings', {
    method: 'PUT',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<CompanySettings>(r));
}

export function inviteMember(data: {
  groupId: string;
  email: string;
  role?: 'owner' | 'admin' | 'member';
}): Promise<GroupMember> {
  return apiFetch('/settings', {
    method: 'POST',
    body: JSON.stringify(data),
  }).then((r) => handleResponse<GroupMember>(r));
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

export interface DashboardData {
  projectStats: Array<{
    id: string;
    name: string;
    currency: string;
    total_hours: number;
    billable_amount: number;
  }>;
  dailyHours: Array<{
    date: string;
    hours: number;
  }>;
  invoiceSummary: Array<{
    status: string;
    count: number;
    total: number;
  }>;
}

export function getDashboard(groupId: string): Promise<DashboardData> {
  return apiFetch(`/dashboard?groupId=${encodeURIComponent(groupId)}`).then((r) =>
    handleResponse<DashboardData>(r)
  );
}
