import { createContext } from 'react';

import type { AppContextValue } from './app-context';
import type { SubscriptionContextValue } from './subscription-context';

// Type-only imports keep context identities stable when Fast Refresh reloads the providers.
export const AppContext = createContext<AppContextValue | null>(null);
export const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);
