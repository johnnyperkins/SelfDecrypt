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

export const encryptFile = async (
  file: File,
  password: string,
): Promise<EncryptionResult> => {
  try {
    const encrypter = new Encrypter()
    encrypter.setPassphrase(password)

    const fileBuffer = await file.arrayBuffer()
    const encryptedBytes = await encrypter.encrypt(new Uint8Array(fileBuffer))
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
