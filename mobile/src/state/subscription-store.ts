import type { BillingStatus } from '../services/backend';
import type { PurchasesAdapter } from '../services/purchases';
import type { CustomerInfo } from 'react-native-purchases';

export type SubscriptionState = {
  owner: string | null;
  status: BillingStatus | null;
  loading: boolean;
  busy: 'purchase' | 'restore' | 'manage' | null;
  error: string | null;
  message: string | null;
  confirming: boolean;
};
export type SubscriptionDestination = '/(tabs)/today' | '/chat' | '/(tabs)/you';
const empty = (owner: string | null = null): SubscriptionState => ({ owner, status: null,
  loading: Boolean(owner), busy: null, error: null, message: null, confirming: false });
const message = (error: unknown, fallback: string) => error && typeof error === 'object'
  && 'message' in error && typeof error.message === 'string' ? error.message : fallback;

/** Access always comes from the server and belongs to one authenticated account. */
export function subscriptionAllowsAccess(enabled: boolean, userId: string | null, state: SubscriptionState) {
  return !enabled || Boolean(userId && state.owner === userId && grantedStatus(state.status));
}

const grantedStatus = (status: BillingStatus | null) => status?.has_access === true;
const errorStatus = (error: unknown) => error && typeof error === 'object' && 'status' in error
  && typeof error.status === 'number' ? error.status : undefined;
const temporaryFailure = (status: number | undefined) => status === undefined || status === 0
  || status === 408 || status === 429 || status >= 500 && status < 600;

/** A known non-paid period needs subscription management, not another purchase or sync loop. */
export function subscriptionRecoveryMessage(status: BillingStatus | null) {
  if (!status?.enabled || status.has_access) return null;
  if (status.phase === 'trial') return 'Your subscription is in a trial period. Arcel Pro access begins after a confirmed payment.';
  if (status.phase === 'grace') return 'Your subscription payment needs attention. Access is paused until payment is confirmed. Manage your subscription to resolve the billing issue.';
  return null;
}

/** SDK entitlement data informs recovery messages; it never grants application access. */
export function hasSDKEntitlement(info: CustomerInfo) {
  return info.entitlements.active.arcel_pro?.isActive === true;
}

export function purchaseError(error: unknown) {
  const value = error && typeof error === 'object' ? error as { code?: unknown; userCancelled?: boolean } : {};
  const code = String(value.code ?? '');
  return {
    cancelled: value.userCancelled === true || code === '1',
    pending: code === '20',
    message: code === '20' ? 'Your payment is awaiting approval. Access will update when the purchase is confirmed.'
      : code === '10' ? 'Could not reach the App Store. Check your connection and try again.'
        : code === '6' ? 'This subscription is already purchased. Use Restore purchases to recover access.'
          : message(error, 'Could not complete this action. Please try again.'),
  };
}

/** Unknown accounts stay blocked; a temporary check failure preserves server-granted access. */
export function subscriptionDestination(enabled: boolean, userId: string | null,
  state: SubscriptionState, destination: SubscriptionDestination = '/(tabs)/today') {
  return subscriptionAllowsAccess(enabled, userId, state) ? destination : '/paywall';
}

export function createSubscriptionStore(options: {
  enabled: boolean;
  purchases: PurchasesAdapter;
  api: (userId: string) => { getBillingStatus: () => Promise<BillingStatus>; syncBilling: () => Promise<BillingStatus> };
  /** Confirmed server denial only; verification failures and local expiry do not discard data. */
  onAccessLost?: (userId: string) => void;
}) {
  let state = empty();
  let generation = 0;
  let request = 0;
  let initializedUser: string | null = null;
  let pendingSync = false;
  let confirmationMessage = 'Your purchase is confirmed, but access is still syncing. Retry to finish.';
  let refreshQueued = false;
  let syncQueued = false;
  let hadAccess = false; // Survives unknown checks so a later denial still clears retained private data.
  let restoredAccess = false; // Keep completion visible through the SDK's immediate follow-up refresh.
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<SubscriptionState>) => {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  };
  const revoke = () => {
    if (!hadAccess || !state.owner) return;
    hadAccess = false;
    options.onAccessLost?.(state.owner);
  };
  const acceptStatus = (status: BillingStatus, fallbackMessage: string | null = null) => {
    if (typeof status?.has_access !== 'boolean') throw new Error('Invalid billing status.');
    if (status.has_access) hadAccess = true;
    else revoke();
    restoredAccess = restoredAccess && status.has_access;
    const recovery = subscriptionRecoveryMessage(status);
    pendingSync = pendingSync && !status.has_access && !recovery;
    publish({ status, loading: false, error: pendingSync ? confirmationMessage : null, confirming: pendingSync,
      message: status.has_access ? restoredAccess ? 'Restore complete. Arcel Pro is active.' : null : recovery ?? fallbackMessage });
  };
  const identify = async (userId: string) => {
    await options.purchases.identify(userId);
    await options.purchases.customerInfo(userId);
    if (state.owner === userId) initializedUser = userId;
  };

  const verificationFailed = (error: unknown) => {
    const status = errorStatus(error);
    restoredAccess = false;
    // Keep the server's grant, including staged rollouts with backend billing off; never trust SDK data.
    publish({ status: grantedStatus(state.status) && temporaryFailure(status) ? state.status : null,
      loading: false, message: null, confirming: pendingSync,
      error: status === 401 ? 'Your session could not be verified. Please sign in again.'
        : pendingSync ? confirmationMessage : 'Could not verify your subscription. Please try again.' });
  };

  /** Keep an existing screen during outages; the backend still authorizes every request. */
  const refresh = async (sync = false): Promise<void> => {
    const userId = state.owner;
    if (!options.enabled || !userId || state.busy) return;
    const epoch = generation; const ticket = ++request;
    const current = () => generation === epoch && request === ticket;
    publish({ loading: true, error: grantedStatus(state.status) ? state.error : null });
    try {
      const api = options.api(userId);
      const status = await (sync || pendingSync ? api.syncBilling() : api.getBillingStatus());
      if (!current()) return;
      acceptStatus(status);
      if (status.enabled && initializedUser !== userId) {
        try { await identify(userId); }
        catch (error) { if (current()) publish({ message: message(error, 'Could not connect to the App Store. Please try again.') }); }
      }
    } catch (error) {
      if (current()) verificationFailed(error);
    }
  };

  const perform = async (kind: NonNullable<SubscriptionState['busy']>): Promise<void> => {
    const userId = state.owner;
    if (!options.enabled || !userId || state.busy
      || kind === 'purchase' && (state.confirming || subscriptionRecoveryMessage(state.status))) return;
    const epoch = generation;
    const current = () => generation === epoch && state.owner === userId;
    ++request;
    restoredAccess = false;
    publish({ busy: kind, error: null, message: null });
    let confirmed = false;
    let verifying = false;
    let verificationTicket = 0;
    let restored = kind === 'restore';
    try {
      await identify(userId);
      if (!current()) return;
      if (kind === 'purchase') {
        const offering = await options.purchases.offering(userId);
        if (!current()) return;
        const result = await options.purchases.paywall(userId, offering);
        if (!current()) return;
        if (result !== 'purchased' && result !== 'restored') return;
        restored = result === 'restored';
        confirmed = result === 'purchased' || hasSDKEntitlement(await options.purchases.customerInfo(userId));
        if (!current()) return;
      } else if (kind === 'restore') {
        const info = await options.purchases.restore(userId);
        if (!current()) return;
        confirmed = hasSDKEntitlement(info);
      } else {
        await options.purchases.manage(userId);
        if (!current()) return;
      }
      pendingSync = pendingSync || confirmed;
      if (confirmed) confirmationMessage = restored
        ? 'Your subscription was restored, but access is still syncing. Retry to finish.'
        : 'Your purchase is confirmed, but access is still syncing. Retry to finish.';
      verifying = true;
      verificationTicket = ++request;
      const status = await options.api(userId).syncBilling();
      if (!current() || request !== verificationTicket) return;
      restoredAccess = restored && status.has_access;
      acceptStatus(status, restored && !confirmed ? 'No active subscription was found for this account.'
        : 'No active subscription is available yet. Restore purchases or try again.');
    } catch (error) {
      if (!current() || verifying && request !== verificationTicket) return;
      const failure = purchaseError(error);
      if (failure.cancelled) return;
      if (verifying) {
        verificationFailed(error);
      } else if (failure.pending) {
        pendingSync = true; confirmationMessage = failure.message;
        publish({ loading: false, confirming: true, message: failure.message });
      } else publish({ loading: false, message: failure.message });
    } finally {
      if (current()) {
        publish({ busy: null });
        if (refreshQueued) { const sync = syncQueued; refreshQueued = false; syncQueued = false; void refresh(sync); }
      }
    }
  };

  /** Expiry requires re-verification; it does not prove that a renewal failed. */
  const invalidate = (userId: string) => {
    if (!options.enabled || state.owner !== userId) return;
    ++request;
    restoredAccess = false;
    publish({ status: grantedStatus(state.status) ? state.status : null, message: null });
    if (state.busy) { refreshQueued = true; return; }
    void refresh();
  };

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setUser(userId: string | null) {
      if (state.owner === userId) return;
      generation++; request++; initializedUser = null; pendingSync = false; refreshQueued = false; syncQueued = false;
      hadAccess = false; restoredAccess = false;
      state = empty(userId); listeners.forEach(listener => listener());
      if (!options.enabled) return;
      // Updating the desired SDK owner immediately fences an in-flight native purchase.
      void options.purchases.identify(userId).catch(() => undefined);
      if (userId) void refresh();
    },
    refresh,
    purchase: () => perform('purchase'),
    restore: () => perform('restore'),
    manage: () => perform('manage'),
    invalidate,
    /** Only the exact backend subscription-required response confirms denial here. */
    deny(userId: string) {
      if (!options.enabled || state.owner !== userId) return;
      revoke();
      publish({ status: null, error: null });
      invalidate(userId);
    },
    sdkChanged() {
      if (initializedUser !== state.owner || !state.owner) return;
      if (state.busy) { refreshQueued = true; syncQueued = true; return; }
      void refresh(true);
    },
  };
}
