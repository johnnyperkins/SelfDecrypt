import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Download, type Page, expect } from '@playwright/test'

export const PASSWORD = 'correct horse battery staple'

export interface TestFile {
  name: string
  mimeType: string
  buffer: Buffer
}

export const textFile: TestFile = {
  name: 'secret.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('hello from selfdecrypt e2e\n'),
}

export const binaryFile: TestFile = {
  name: 'blob.bin',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(Uint8Array.from({ length: 256 }, (_, i) => i)),
}

export const NOTE_TEXT = 'top secret note: the cake is a lie'

// Fills the encrypt form (assumed already rendered) and clicks Encrypt.
export async function fillEncryptForm(
  page: Page,
  options: { files?: TestFile[]; text?: string; password: string },
): Promise<void> {
  const { files = [], text, password } = options

  if (files.length > 0) {
    await page.setInputFiles('#fileInput', files)
    await expect(page.locator('#selectedFilesList li')).toHaveCount(
      files.length,
    )
  }
  if (text !== undefined) {
    await page.fill('#textInput', text)
  }
  await page.fill('#passwordInput', password)
  await page.click('#encryptButton')
}

// Waits out the encrypt (first run in dev mode triggers an in-process
// production build behind /__self.html, so allow a generous timeout), then
// downloads the generated vault and returns its saved path.
export async function saveGeneratedVault(page: Page): Promise<string> {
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
  return saveDownloadAs(download, 'SelfDecrypt.html')
}

// A download's own path is an extensionless temp name, and Chromium only
// renders a file:// page as HTML when the path says .html.
export async function saveDownloadAs(
  download: Download,
  filename: string,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'selfdecrypt-e2e-'))
  const savedPath = join(dir, filename)
  await download.saveAs(savedPath)
  return savedPath
}

// Encrypts files and/or a text note through the UI and returns the path of
// the downloaded SelfDecrypt.html.
export async function encryptToSelfHtml(
  page: Page,
  options: { files?: TestFile[]; text?: string; password: string },
): Promise<string> {
  await page.goto('/')
  await fillEncryptForm(page, options)
  return saveGeneratedVault(page)
}

export async function downloadedBytes(download: Download): Promise<Buffer> {
  const path = await download.path()
  return readFile(path)
}

// Opens a generated file, decrypts it, and returns the auto-download a
// single-file vault triggers.
export async function decryptAndDownload(
  page: Page,
  selfHtmlPath: string,
  password: string,
): Promise<Download> {
  await page.goto(`file://${selfHtmlPath}`)
  await page.fill('#decryptPassword', password)

  const downloadPromise = page.waitForEvent('download')
  await page.click('#decryptButton')
  return downloadPromise
}

// A generated artifact must not leak plaintext secrets and must carry exactly
// one payload block (clones must not accumulate stale payloads).
export function expectCleanArtifact(html: string, secrets: string[]): void {
  for (const secret of secrets) {
    expect(html).not.toContain(secret)
  }
  expect(html.match(/id="payload"/g)).toHaveLength(1)
}
