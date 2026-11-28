export interface ColumnInfo {
  cid: number;
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
  fromRelation?: boolean;
}

export interface IndexInfo {
  name: string;
  unique: boolean;
  origin: string;
  columns: string[];
}

export interface TableSummary {
  name: string;
  hasCedulaColumn: boolean;
  cedulaColumn: string | null;
  columnCount: number;
}

export interface DistritosRelationInfo {
  sourceTable: string;
  sourceDepartCol: string;
  sourceDistritoCol: string;
  lookupTable: string;
  lookupDepartCol: string;
  lookupDistritoCol: string;
  departDesCol: string | null;
  distritoDesCol: string | null;
}

export interface PadronStatus {
  configured: boolean;
  connected: boolean;
  error?: string;
  warning?: string;
  requiredEnv?: string[];
  optionalEnv?: string[];
  tables?: TableSummary[];
  activeTable?: string | null;
  cedulaColumn?: string | null;
  columns?: ColumnInfo[];
  indexes?: IndexInfo[];
  hasCedulaIndex?: boolean;
  relation?: DistritosRelationInfo | null;
  totalRows?: number;
}

export type PadronRecord = Record<string, string | number | boolean | null>;

export interface LookupResponse {
  items: PadronRecord[];
  count: number;
  queryTimeMs: number;
  table: string;
  cedulaColumn: string;
  columns: ColumnInfo[];
  hasCedulaIndex: boolean;
  relation?: DistritosRelationInfo | null;
  mode: 'exact';
}

export interface ListResponse {
  items: PadronRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  columns: ColumnInfo[];
  table: string;
  cedulaColumn: string | null;
  relation?: DistritosRelationInfo | null;
  searchCol?: string;
  queryTimeMs: number;
}

export interface BatchResponse {
  totalRequested: number;
  matchedCount: number;
  missingCount: number;
  items: PadronRecord[];
  missingCedulas: string[];
  columns: ColumnInfo[];
  cedulaColumn: string;
  table: string;
  relation?: DistritosRelationInfo | null;
  queryTimeMs: number;
}

export type UserRole = 'admin' | 'supervisor' | 'consultor' | 'personalizado';

export interface UserPermissions {
  canLookup: boolean;
  canExplorer: boolean;
  canBatch: boolean;
  canExport: boolean;
  canSchema: boolean;
  canManageUsers: boolean;
  canCustomizeSite: boolean;
}

export interface AppUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  permissions: UserPermissions;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SiteSettings {
  organizationLabel: string;
  movementLabel: string;
  mainTitle: string;
  subtitle: string;
  sidebarBrand: string;
  sidebarFooterTitle: string;
  sidebarFooterSubtitle: string;
  lookupSectionTitle: string;
  lookupButtonText: string;
  searchPlaceholder: string;
  footerProgramInfo: string;
  footerDeveloperInfo: string;
  contactEmail: string;
  contactWhatsapp: string;
  bannerImageUrl: string;
  faviconImageUrl: string;
  coverBgColor: string;
  coverTextColor: string;
  coverAccentColor: string;
  pageBgColor: string;
  cardBgColor: string;
  primaryButtonColor: string;
  sidebarBgColor: string;
  nPartidoColor: string;
  fieldLabels: Record<string, string>;
}

export interface AuthStateResponse {
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  user: AppUser | null;
  settings: SiteSettings;
}

export type ActiveTab = 'lookup' | 'explorer' | 'batch' | 'schema' | 'admin';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface AnalyticsSummary {
  totalQueries: number;
  todayQueries: number;
  activeConnectionsCount: number;
  uniqueIpsCount: number;
}

export interface QueriesByDatePoint {
  date: string;
  label: string;
  total: number;
  lookup: number;
  explorer: number;
  batch: number;
}

export interface IpActivityPoint {
  ip: string;
  queries: number;
  activeSessions: number;
  lastSeenAt: string;
  users: string[];
}

export interface ActiveIpSession {
  ip: string;
  username: string;
  fullName: string;
  role: UserRole;
  lastSeenAt: string;
  createdAt: string;
  userAgent: string;
}

export interface AdminAnalyticsResponse {
  days: number;
  summary: AnalyticsSummary;
  queriesByDate: QueriesByDatePoint[];
  ipActivity: IpActivityPoint[];
  activeSessions: ActiveIpSession[];
}

