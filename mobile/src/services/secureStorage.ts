import * as Keychain from 'react-native-keychain';

/** Small key/value adapter backed by Android Keystore (via Keychain). */
export const secureStorage = {
  async getItemAsync(key: string): Promise<string | null> {
    const credentials = await Keychain.getGenericPassword({ service: key });
    return credentials ? credentials.password : null;
  },

  async setItemAsync(key: string, value: string): Promise<void> {
    await Keychain.setGenericPassword(key, value, { service: key });
  },

  async deleteItemAsync(key: string): Promise<void> {
    await Keychain.resetGenericPassword({ service: key });
  },
};
