import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'arcel.hasSignedIn';

/** Remember that an account has used this device, so the auth screen offers sign-in first. */
export function rememberSignedIn() {
  void AsyncStorage.setItem(KEY, '1').catch(() => undefined);
}

/** A deleted account should not be greeted with sign-in next time. */
export function forgetSignedIn() {
  void AsyncStorage.removeItem(KEY).catch(() => undefined);
}

export async function hasSignedInBefore(): Promise<boolean> {
  try { return (await AsyncStorage.getItem(KEY)) === '1'; }
  catch { return false; }
}
