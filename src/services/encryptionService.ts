import { Decrypter, Encrypter } from 'age-encryption'

export enum EncryptionError {
  EncryptionFailed = 'EncryptionFailed',
  DecryptionFailed = 'DecryptionFailed',
}

export type EncryptionResultSuccess = {
  success: true
  value: Uint8Array<ArrayBufferLike>
}
export type EncryptionResultFailure = { success: false; error: EncryptionError }

export type EncryptionResult = EncryptionResultSuccess | EncryptionResultFailure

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
    return { success: false, error: EncryptionError.EncryptionFailed }
  }
}

export const decryptFile = async (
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
    return { success: false, error: EncryptionError.DecryptionFailed }
  }
}
