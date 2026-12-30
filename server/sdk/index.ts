/**
 * Public Module SDK — the only contract business modules may depend on.
 *
 * Modules live in their own folders/repositories and must not import Core
 * implementation files (`server/core/**`, `server/utils/**`) directly. This
 * entry point re-exports the versioned contracts they need:
 *
 * - Manifest / definition / lifecycle / migration types and validators
 * - API, Tool and UI registries
 * - Permission primitives (`permMatches`, `authorize`, action types)
 * - DataScope contracts (`registerDataScopeResolver`, resolution types)
 * - Audit contract (`writeAudit`, audit entry types)
 * - Generic CRUD registration (`registerDashboardTable`, `registerTableValidator`)
 *   and the metadata types modules use to declare their tables
 * - Host services a module legitimately shares: the database (plus the few host
 *   tables it references), configs, auth / session, users, file storage,
 *   credits, membership, notifications, rate limiting and the sitemap registry
 *
 * `MODULE_API_VERSION` in `server/core/moduleManifest.ts` governs breaking
 * changes to this surface: bump it and require a matching `apiVersion` in every
 * module manifest when a contract changes incompatibly.
 */
export * from '../core/moduleSdk'
export * from '../core/capability'
export * from '../core/conversation'
export * from '../core/componentBlock'
export * from '../core/componentCatalog'
export * from '../core/componentMetrics'
export * from '../core/whiteboard'
/**
 * Module database access. Modules must reach the host database through this
 * export (or their own `server/database` folder) so the coupling surface stays
 * explicit and auditable. `schema` is the host table namespace, for the few
 * tables a module references (foreign keys, config rows, user rows).
 */
export { db, pool, schema } from '../database'
export type { Database } from '../database'
export type { WxUser } from '../database/schema'

/**
 * Host tables a module may reference (foreign keys, config rows, user rows).
 * They are read/written through the module's own queries; the schema stays
 * owned by the host.
 */
export { configs, files, roles, tokens, users, wxUsers } from '../database/schema'

/**
 * Module auth access: resolve the caller from the session cookie (or the
 * mini-program Bearer token) and reuse the host's permission primitives below.
 */
export {
  getAuthContext,
  getOrganizationContext,
  getSessionUser,
  isAdmin,
  requireAdmin,
  requireDashboardAccess,
  requireUser
} from '../utils/auth'
export type { AuthContext, OrganizationContext } from '../core/authContext'
export { hashPassword, verifyPassword } from '../utils/password'
export { getWxUserByToken, wxApiPost } from '../utils/wx'
export { SESSION_COOKIE_NAME, readSessionToken } from '../utils/session'
export {
  findRoleByName,
  findUserByEmail,
  findUserByUsername,
  findUserByUsernameOrEmail
} from '../utils/users'
export type { RoleRow, UserRow } from '../utils/users'
export { getAllConfigs, getConfig, getConfigValue, upsertConfig } from '../utils/configs'
export { verifyCaptcha } from '../utils/captcha'
export { enforceRateLimit } from '../utils/rateLimit'
export { buildStoragePath, calculateHash, createStorageStream, fileExists, formatContentDisposition, getAbsolutePath, saveToStorage } from '../utils/fileStorage'
export { getCreditBalance, refundCredits, spendCredits } from '../utils/credits'
export { userIsMember } from '../utils/membership'
/**
 * Payment gateways for modules that sell their own goods. Orders live in the
 * host order tables; a module registers the fulfilment of its `bizType` and
 * reads back the order status through these helpers.
 */
export {
  buildAlipayPagePayUrl,
  getAlipayConfig,
  isAlipayEnabled,
  queryAlipayOrderByOutTradeNo
} from '../utils/alipay'
export type { AlipayPayParams, AlipayQueryResult } from '../utils/alipay'
export {
  createNativeOrder,
  getWxPayConfig,
  isWxPayEnabled,
  queryWxPayOrderByOutTradeNo
} from '../utils/wxPay'
export {
  createCheckoutSession,
  getStripeConfig,
  isStripeEnabled,
  retrieveStripeSession
} from '../utils/stripe'
export { fulfilRegisteredOrder, registerOrderFulfiller } from '../utils/orderFulfilment'
export type { OrderFulfilmentInput, OrderFulfiller } from '../utils/orderFulfilment'
/**
 * Host wallet: a per-user balance ledger modules sell against. Top-ups are
 * host-owned (`wallet.recharge` gateway orders); a module debits the balance
 * inside `runWalletTransaction` so its own rows commit with the ledger row.
 */
export {
  adjustWallet,
  creditWallet,
  getWalletBalance,
  insertWalletLedgerRow,
  isWalletEnabled,
  listWalletTransactions,
  readWalletBalance,
  requireWalletEnabled,
  runWalletTransaction,
  WALLET_BIZ_TYPE,
  WALLET_ENABLED_KEY
} from '../utils/wallet'
export type {
  WalletLedgerInput,
  WalletQueryClient,
  WalletTransactionRow,
  WalletTxKind
} from '../utils/wallet'
export { enforceCourseAiAccess, parseDocPagePath, registerCourseGate } from '../utils/courseGate'
export type { CourseGate, CourseGateInput } from '../utils/courseGate'
export { resolveSiteOrigin } from '../utils/site'
export { createNotification } from '../utils/notifications'
export { localizedSitemapPath, registerSitemapProvider, SEO_LOCALES } from '../utils/sitemap'
/**
 * Server-side LLM access for business modules (AI features). API keys and
 * provider configs stay server-side; modules never read credentials directly.
 */
export { loadLlmConfig, runLlmChatSync, runLlmChatTurn } from '../utils/llm'
export * from '../utils/contentMigrationHooks'
export * from '../utils/docAccess'
export { renderHtmlBlockMath, renderHtmlBlockMathInContent } from '../utils/htmlMath'
export { validateModuleManifests, CORE_VERSION, MODULE_API_VERSION } from '../core/moduleManifest'
export {
  ADMIN_ONLY_TABLES,
  authorize,
  permMatches,
  roleCanAccessTable,
  roleCanTableAction,
  roleHasDashboardAccess
} from '../core/permissions'
export type {
  PermissionContext,
  PermissionDecision,
  ResourceRef,
  TableAction
} from '../core/permissions'
export * from '../core/dataScope'
export * from '../core/audit'
export { DEFAULT_MENU, autoDiscoverTable, registerDashboardTable, registerDrizzleSchema } from '../utils/dashboard/tables'
export { registerTableValidator } from '../utils/dashboard/tableValidators'
export type { TableValidationContext, TableValidator } from '../utils/dashboard/tableValidators'
export type { FieldMeta, TableFeatures, TableMeta } from '../../app/types/dashboard'
