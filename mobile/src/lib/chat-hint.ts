import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'arcel.chatOpened';

/** Remember that chat has been opened from the bubble, so its "Ask Arcel" label isn't shown again. */
export function rememberChatOpened() {
  void AsyncStorage.setItem(KEY, '1').catch(() => undefined);
}

export async function hasOpenedChat(): Promise<boolean> {
  // If storage can't be read, skip the label rather than show it every time.
  try { return (await AsyncStorage.getItem(KEY)) === '1'; }
  catch { return true; }
}
