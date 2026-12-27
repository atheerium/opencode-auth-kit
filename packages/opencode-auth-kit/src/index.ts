export { defineProviderAuth } from './plugin.js'
export type { PluginHooks, ProviderAuthPlugin } from './plugin.js'

export type {
  ApiKeyAuthSpec,
  AuthRecord,
  AuthSpec,
  ClientLike,
  ConfigModel,
  DeviceCodeAuthSpec,
  GetAuth,
  ModelSpec,
  ModelsSpec,
  NormalizedSpec,
  PluginInput,
  ProviderAuthSpec,
  ProviderContext,
  QuotaCredits,
  QuotaResult,
  QuotaSpec,
  QuotaWindow,
} from './types.js'

export { windowSpanSeconds } from './normalize.js'

import { defineProviderAuth } from './plugin.js'
import {
  methodLabels,
  normalizeModel,
  normalizeQuotaResult,
  normalizeQuotaWindow,
  normalizeSpec,
  resolveToken,
  toConfigModel,
} from './normalize.js'
import { defaultLockDir, lockPath, withLock } from './lock.js'
import {
  OAuthError,
  exchangeRefresh,
  makeDeviceMethod,
  needsRefresh,
  pollDeviceToken,
  refreshUnderLock,
  requestDeviceCode,
  withLockRefresh,
} from './device.js'

/**
 * Internals for tests. Kept on a plain object so hosts that call every exported function as a
 * plugin do not mistake one for a plugin (this package is a library, not a plugin).
 */
export const _internal = {
  defineProviderAuth,
  normalizeSpec,
  normalizeModel,
  toConfigModel,
  normalizeQuotaResult,
  normalizeQuotaWindow,
  resolveToken,
  methodLabels,
  defaultLockDir,
  lockPath,
  withLock,
  withLockRefresh,
  OAuthError,
  requestDeviceCode,
  pollDeviceToken,
  makeDeviceMethod,
  exchangeRefresh,
  needsRefresh,
  refreshUnderLock,
}
