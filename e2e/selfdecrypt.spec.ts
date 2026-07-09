import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Page, expect, test } from '@playwright/test'

const PASSWORD = 'correct horse battery staple'

interface TestFile {
  name: string
  mimeType: string
  buffer: Buffer
}

const textFile: TestFile = {
  name: 'secret.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('hello from selfdecrypt e2e\n'),
}

const binaryFile: TestFile = {
  name: 'blob.bin',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(Uint8Array.from({ length: 256 }, (_, i) => i)),
}

// Encrypts `file` through the UI and returns the path of the downloaded
// SelfDecrypt.html. First run in dev mode triggers an in-process production
// build behind /__self.html, so allow a generous timeout.
async function encryptToSelfHtml(
  page: Page,
  file: TestFile,
  password: string,
): Promise<string> {
  await page.goto('/')
  await page.setInputFiles('#fileInput', file)
  await page.fill('#passwordInput', password)
  await page.click('#encryptButton')

  await expect(page.locator('#statusMessage')).toHaveText(
    /Encrypted - download ready below/,
    {
      timeout: 60_000,
    },
  )

  const downloadPromise = page.waitForEvent('download')
  await page.click('#downloadLink')
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('SelfDecrypt.html')

  const dir = await mkdtemp(join(tmpdir(), 'selfdecrypt-e2e-'))
  const savedPath = join(dir, 'SelfDecrypt.html')
  await download.saveAs(savedPath)
  return savedPath
}

test('encrypt/decrypt roundtrip recovers the original text file', async ({
  page,
}) => {
  const selfHtmlPath = await encryptToSelfHtml(page, textFile, PASSWORD)

  await page.goto(`file://${selfHtmlPath}`)
  await expect(page.locator('#decryptFilename')).toContainText(textFile.name)

  await page.fill('#decryptPassword', PASSWORD)
  const downloadPromise = page.waitForEvent('download')
  await page.click('#decryptButton')
  const download = await downloadPromise

  expect(download.suggestedFilename()).toBe(textFile.name)
  const path = await download.path()
  const { readFile } = await import('node:fs/promises')
  expect(await readFile(path)).toEqual(textFile.buffer)
  await expect(page.locator('#statusMessage')).toHaveText(
    /Decrypted - download started/,
  )
})

test('roundtrip preserves binary content byte for byte', async ({ page }) => {
  const selfHtmlPath = await encryptToSelfHtml(page, binaryFile, PASSWORD)

  await page.goto(`file://${selfHtmlPath}`)
  await page.fill('#decryptPassword', PASSWORD)
  const downloadPromise = page.waitForEvent('download')
  await page.click('#decryptButton')
  const download = await downloadPromise

  const path = await download.path()
  const { readFile } = await import('node:fs/promises')
  expect(await readFile(path)).toEqual(binaryFile.buffer)
})

test('wrong password shows error and downloads nothing', async ({ page }) => {
  const selfHtmlPath = await encryptToSelfHtml(page, textFile, PASSWORD)

  await page.goto(`file://${selfHtmlPath}`)
  await page.fill('#decryptPassword', 'not the password')

  let downloaded = false
  page.on('download', () => {
    downloaded = true
  })
  await page.click('#decryptButton')

  await expect(page.locator('#errorMessage')).toHaveText(
    /Decryption failed. Incorrect password or corrupted file/,
  )
  expect(downloaded).toBe(false)
})

test('encrypt page rejects submit without file and password', async ({
  page,
}) => {
  await page.goto('/')
  await page.click('#encryptButton')
  await expect(page.locator('#errorMessage')).toHaveText(
    /Please select a file and enter a password/,
  )
})

test('decrypt page rejects empty password', async ({ page }) => {
  const selfHtmlPath = await encryptToSelfHtml(page, textFile, PASSWORD)

  await page.goto(`file://${selfHtmlPath}`)
  await page.click('#decryptButton')
  await expect(page.locator('#errorMessage')).toHaveText(
    /Please enter the decryption password/,
  )
})

test('cloning chains: a generated file produces a working second-generation clone', async ({
  page,
}) => {
  // Generation 1: app encrypts textFile.
  const gen1Path = await encryptToSelfHtml(page, textFile, PASSWORD)

  // Generation 2: gen1 clone encrypts binaryFile with a different password.
  await page.goto(`file://${gen1Path}`)
  await page.click('#switchToEncrypt')
  await expect(page.locator('#encryptButton')).toBeVisible()

  const gen2Password = 'second password'
  await page.setInputFiles('#fileInput', binaryFile)
  await page.fill('#passwordInput', gen2Password)
  await page.click('#encryptButton')
  await expect(page.locator('#statusMessage')).toHaveText(
    /Encrypted - download ready below/,
    {
      timeout: 60_000,
    },
  )

  const downloadPromise = page.waitForEvent('download')
  await page.click('#downloadLink')
  const download = await downloadPromise
  const dir = await mkdtemp(join(tmpdir(), 'selfdecrypt-e2e-gen2-'))
  const gen2Path = join(dir, 'SelfDecrypt.html')
  await download.saveAs(gen2Path)

  // Gen2 clone must decrypt on its own, carry the new payload only, and not
  // remember gen1's file.
  await page.goto(`file://${gen2Path}`)
  await expect(page.locator('#decryptFilename')).toContainText(binaryFile.name)

  await page.fill('#decryptPassword', gen2Password)
  const decryptDownloadPromise = page.waitForEvent('download')
  await page.click('#decryptButton')
  const decryptDownload = await decryptDownloadPromise

  expect(decryptDownload.suggestedFilename()).toBe(binaryFile.name)
  const path = await decryptDownload.path()
  const { readFile } = await import('node:fs/promises')
  expect(await readFile(path)).toEqual(binaryFile.buffer)

  // Exactly one payload block: clones must not accumulate stale payloads.
  const gen2Html = await readFile(gen2Path, 'utf8')
  expect(gen2Html.match(/id="payload"/g)).toHaveLength(1)
  expect(gen2Html).not.toContain(textFile.name)
})
