import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type Download, type Page, expect, test } from '@playwright/test'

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

const NOTE_TEXT = 'top secret note: the cake is a lie'

// Encrypts files and/or a text note through the UI and returns the path of
// the downloaded SelfDecrypt.html. First run in dev mode triggers an
// in-process production build behind /__self.html, so allow a generous
// timeout.
async function encryptToSelfHtml(
  page: Page,
  options: { files?: TestFile[]; text?: string; password: string },
): Promise<string> {
  const { files = [], text, password } = options

  await page.goto('/')
  await fillEncryptForm(page, { files, text, password })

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

// Fills the encrypt form (assumed already rendered) and clicks Encrypt.
async function fillEncryptForm(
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

async function downloadedBytes(download: Download): Promise<Buffer> {
  const path = await download.path()
  return readFile(path)
}

// Opens a generated file, decrypts it, and returns the download it triggers -
// either the auto-download of a single-file vault or the one started by
// clicking `downloadSelector` in the results list.
async function decryptAndDownload(
  page: Page,
  selfHtmlPath: string,
  password: string,
  downloadSelector?: string,
): Promise<Download> {
  await page.goto(`file://${selfHtmlPath}`)
  await page.fill('#decryptPassword', password)

  const downloadPromise = page.waitForEvent('download')
  await page.click('#decryptButton')
  if (downloadSelector) {
    await page.click(downloadSelector)
  }
  return downloadPromise
}

// A generated artifact must not leak plaintext secrets and must carry exactly
// one payload block (clones must not accumulate stale payloads).
function expectCleanArtifact(html: string, secrets: string[]): void {
  for (const secret of secrets) {
    expect(html).not.toContain(secret)
  }
  expect(html.match(/id="payload"/g)).toHaveLength(1)
}

test('text-only roundtrip renders the note with a Copy button', async ({
  page,
}) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    text: NOTE_TEXT,
    password: PASSWORD,
  })

  await page.goto(`file://${selfHtmlPath}`)
  await expect(page.locator('#decryptVaultInfo')).toContainText(
    /Encrypted vault \(/,
  )

  await page.fill('#decryptPassword', PASSWORD)

  let downloaded = false
  page.on('download', () => {
    downloaded = true
  })
  await page.click('#decryptButton')

  await expect(page.locator('#decryptResults pre')).toHaveText(NOTE_TEXT)
  await expect(
    page.locator('#decryptResults button', { hasText: 'Copy' }),
  ).toBeVisible()
  await expect(page.locator('#statusMessage')).toHaveText(
    /Decrypted - contents below/,
  )
  expect(downloaded).toBe(false)
})

test('multi-file roundtrip recovers both files byte for byte', async ({
  page,
}) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [textFile, binaryFile],
    password: PASSWORD,
  })

  await page.goto(`file://${selfHtmlPath}`)
  await page.fill('#decryptPassword', PASSWORD)
  await page.click('#decryptButton')

  const fileItems = page.locator('#decryptResults .file-list li')
  await expect(fileItems).toHaveCount(2)
  await expect(page.locator('#statusMessage')).toHaveText(
    /Decrypted - contents below/,
  )

  for (const original of [textFile, binaryFile]) {
    const item = fileItems.filter({ hasText: original.name })
    const downloadPromise = page.waitForEvent('download')
    await item.getByRole('button', { name: 'Download' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe(original.name)
    expect(await downloadedBytes(download)).toEqual(original.buffer)
  }
})

test('mixed roundtrip renders the note and offers the file for download', async ({
  page,
}) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [binaryFile],
    text: NOTE_TEXT,
    password: PASSWORD,
  })

  await page.goto(`file://${selfHtmlPath}`)
  await page.fill('#decryptPassword', PASSWORD)
  await page.click('#decryptButton')

  await expect(page.locator('#decryptResults pre')).toHaveText(NOTE_TEXT)

  const fileItem = page
    .locator('#decryptResults .file-list li')
    .filter({ hasText: binaryFile.name })
  const downloadPromise = page.waitForEvent('download')
  await fileItem.getByRole('button', { name: 'Download' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe(binaryFile.name)
  expect(await downloadedBytes(download)).toEqual(binaryFile.buffer)
})

test('single file with no note auto-downloads on decrypt', async ({ page }) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [binaryFile],
    password: PASSWORD,
  })

  const download = await decryptAndDownload(page, selfHtmlPath, PASSWORD)

  expect(download.suggestedFilename()).toBe(binaryFile.name)
  expect(await downloadedBytes(download)).toEqual(binaryFile.buffer)
  await expect(page.locator('#statusMessage')).toHaveText(
    /Decrypted - download started/,
  )
})

test('wrong password shows error and downloads nothing', async ({ page }) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [textFile],
    password: PASSWORD,
  })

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

test('encrypt page rejects submit with no files and empty text', async ({
  page,
}) => {
  await page.goto('/')
  await page.fill('#textInput', '   ')
  await page.click('#encryptButton')
  await expect(page.locator('#errorMessage')).toHaveText(
    /Please add at least one file or a text note/,
  )
})

test('decrypt page rejects empty password', async ({ page }) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [textFile],
    password: PASSWORD,
  })

  await page.goto(`file://${selfHtmlPath}`)
  await page.click('#decryptButton')
  await expect(page.locator('#errorMessage')).toHaveText(
    /Please enter the decryption password/,
  )
})

test('generated file does not leak original filenames in its source', async ({
  page,
}) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [textFile, binaryFile],
    text: NOTE_TEXT,
    password: PASSWORD,
  })

  // Belt as well as braces: the CSP blocks egress, and there is nothing in the
  // artifact that tries. This also pins dev-generated clones to the same shape
  // as `vite build` output - the e2e suite only ever sees the dev ones, so a
  // config option applied to one and not the other would ship untested.
  const html = await readFile(selfHtmlPath, 'utf8')
  expect(html).not.toContain('fetch(')
  expectCleanArtifact(html, [textFile.name, binaryFile.name, NOTE_TEXT])
})

test('generated file carries a CSP that blocks every egress channel', async ({
  page,
}) => {
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [textFile],
    password: PASSWORD,
  })

  // A policy that also breaks the app is worse than none, so this asserts the
  // whole decrypt path runs under it and trips no violations.
  const violations: string[] = []
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) {
      violations.push(message.text())
    }
  })

  const download = await decryptAndDownload(page, selfHtmlPath, PASSWORD)

  // Read back through the parser rather than off the raw source: what matters
  // is the policy the browser ends up enforcing, not how it was serialized.
  // Asserted whole so nothing quietly loosens - an added connect-src fails here.
  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content')
  expect(policy).toBe(
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'",
  )

  expect(await downloadedBytes(download)).toEqual(textFile.buffer)
  expect(violations).toEqual([])
})

test('a hostile entry name cannot disguise what the download is', async ({
  page,
}) => {
  // The vault author picks these names and the recipient never sees them
  // before saving. A bidi override renders "3pm‮gnp.exe" as "3pmexe.png".
  const disguised: TestFile = {
    name: '3pm‮gnp.exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('payload'),
  }
  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [disguised],
    password: PASSWORD,
  })

  const download = await decryptAndDownload(page, selfHtmlPath, PASSWORD)

  expect(download.suggestedFilename()).toBe('3pmgnp.exe')
  expect(await downloadedBytes(download)).toEqual(disguised.buffer)
})

test('every control has an accessible name', async ({ page }) => {
  await page.goto('/')

  // getByLabel resolves the accessible name, so these fail if a control is
  // left with only a placeholder - which is not a name, and disappears the
  // moment anything is typed.
  await expect(page.getByLabel('Files to encrypt')).toBeAttached()
  await expect(page.getByLabel('Text note')).toBeAttached()
  await expect(page.getByLabel('Password')).toBeAttached()
  await expect(
    page.getByRole('button', { name: 'Encrypt', exact: true }),
  ).toBeAttached()
})

test('errors reach a live region that was being watched beforehand', async ({
  page,
}) => {
  await page.goto('/')

  // The region has to be in the accessibility tree BEFORE the text arrives.
  // A node that appears already populated announces nothing, which is exactly
  // what the visible in-template message does - hence the separate mirror.
  const alert = page.getByRole('alert')
  await expect(alert).toBeAttached()
  await expect(alert).toHaveText('')
  expect(await alert.evaluate((el) => getComputedStyle(el).display)).not.toBe(
    'none',
  )

  await page.click('#encryptButton')
  await expect(alert).toHaveText(/at least one file or a text note/)

  // Cleared again on the next attempt, so a stale error is never re-announced.
  await page.getByLabel('Text note').fill('a note')
  await page.getByLabel('Password').fill(PASSWORD)
  await page.click('#encryptButton')
  await expect(alert).toHaveText('')
  await expect(page.getByRole('status')).toHaveText(/Encrypted/, {
    timeout: 60_000,
  })
})

test('cloning chains: a generated file produces a working second-generation clone', async ({
  page,
}) => {
  // Generation 1: app encrypts textFile.
  const gen1Path = await encryptToSelfHtml(page, {
    files: [textFile],
    password: PASSWORD,
  })

  // Generation 2: gen1 clone encrypts binaryFile with a different password.
  await page.goto(`file://${gen1Path}`)
  await page.click('#switchToEncrypt')
  await expect(page.locator('#encryptButton')).toBeVisible()

  const gen2Password = 'second password'
  await fillEncryptForm(page, {
    files: [binaryFile],
    password: gen2Password,
  })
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
  await expect(page.locator('#decryptVaultInfo')).toContainText(
    /Encrypted vault \(/,
  )

  await page.fill('#decryptPassword', gen2Password)
  const decryptDownloadPromise = page.waitForEvent('download')
  await page.click('#decryptButton')
  const decryptDownload = await decryptDownloadPromise

  expect(decryptDownload.suggestedFilename()).toBe(binaryFile.name)
  expect(await downloadedBytes(decryptDownload)).toEqual(binaryFile.buffer)

  const gen2Html = await readFile(gen2Path, 'utf8')
  expectCleanArtifact(gen2Html, [textFile.name, binaryFile.name])
})
