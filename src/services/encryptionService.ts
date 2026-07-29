import { Decrypter, Encrypter } from 'age-encryption'

// Failure carries no detail on purpose: which operation failed is already
// known at the call site, and the underlying cause goes to the console for
// whoever is debugging - the UI shows the same message either way.
export type EncryptionResult =
  | { success: true; value: Uint8Array<ArrayBufferLike> }
  | { success: false }

export const encryptBytes = async (
  bytes: Uint8Array,
  password: string,
): Promise<EncryptionResult> => {
  try {
    const encrypter = new Encrypter()
    encrypter.setPassphrase(password)

    const encryptedBytes = await encrypter.encrypt(bytes)
    return { success: true, value: encryptedBytes }
  } catch (error) {
    console.error(error)
    return { success: false }
  }
}

export const decryptBytes = async (
  ciphertext: Uint8Array,
  password: string,
): Promise<EncryptionResult> => {
  try {
    const decrypter = new Decrypter()
    decrypter.addPassphrase(password)
    const decryptedBytes = await decrypter.decrypt(ciphertext)
    return { success: true, value: decryptedBytes }
  } catch (error) {
    console.error(error)
    return { success: false }
  }
}
