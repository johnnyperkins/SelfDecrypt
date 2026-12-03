import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import {
  NOTE_TEXT,
  PASSWORD,
  type TestFile,
  binaryFile,
  decryptAndDownload,
  downloadedBytes,
  encryptToSelfHtml,
  expectCleanArtifact,
  fillEncryptForm,
  saveDownloadAs,
  saveGeneratedVault,
  textFile,
} from './helpers'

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

test('a multi-megabyte file roundtrips byte for byte', async ({ page }) => {
  // The full pipeline - encrypt, base64, snapshot splice, blob download,
  // reopen from file://, parse the multi-MB inline JSON, decode, decrypt -
  // holds several copies of the vault at once; the small fixtures above never
  // stress it.
  test.slow()
  const bigFile: TestFile = {
    name: 'big.bin',
    mimeType: 'application/octet-stream',
    buffer: randomBytes(4 * 1024 * 1024),
  }

  const selfHtmlPath = await encryptToSelfHtml(page, {
    files: [bigFile],
    password: PASSWORD,
  })

  const download = await decryptAndDownload(page, selfHtmlPath, PASSWORD)

  expect(download.suggestedFilename()).toBe(bigFile.name)
  expect(await downloadedBytes(download)).toEqual(bigFile.buffer)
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

test('files dropped on the dropzone enter the vault like picked ones', async ({
  page,
}) => {
  await page.goto('/')

  // A synthetic Event with a real DataTransfer rather than page.setInputFiles:
  // setInputFiles assigns input.files directly over CDP and never exercises
  // the drop path this test exists to cover.
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(
      new File(['dropped contents'], 'dropped.txt', { type: 'text/plain' }),
    )
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
    const zone = document.getElementById('dropzone')
    if (!zone) {
      throw new Error('missing dropzone')
    }
    zone.dispatchEvent(drop)
  })

  const items = page.locator('#selectedFilesList li')
  await expect(items).toHaveCount(1)
  await expect(items.first()).toContainText('dropped.txt')
})

test('the hosted page saves a working offline copy of itself', async ({
  page,
}) => {
  await page.goto('/')

  const downloadPromise = page.waitForEvent('download', { timeout: 60_000 })
  await page.click('#downloadAppLink')
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('SelfDecrypt-empty.html')

  const savedPath = await saveDownloadAs(download, 'SelfDecrypt-empty.html')
  await page.goto(`file://${savedPath}`)
  await expect(page.locator('#encryptButton')).toBeVisible()
  await expect(page.locator('#decryptButton')).toHaveCount(0)
})

test('the peek button reveals and re-hides the passphrase', async ({
  page,
}) => {
  await page.goto('/')
  await page.fill('#passwordInput', PASSWORD)

  const field = page.locator('#passwordInput')
  await expect(field).toHaveAttribute('type', 'password')

  await page.click('#passwordToggle')
  await expect(field).toHaveAttribute('type', 'text')
  await expect(field).toHaveValue(PASSWORD)

  await page.click('#passwordToggle')
  await expect(field).toHaveAttribute('type', 'password')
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
  const gen2Path = await saveGeneratedVault(page)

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

test('extension-injected DOM does not ship inside generated clones', async ({
  page,
}) => {
  const gen1Path = await encryptToSelfHtml(page, {
    files: [textFile],
    password: PASSWORD,
  })

  // Simulate a content script that mutates the DOM before the app captures
  // its snapshot: init scripts run before page scripts, so this listener is
  // registered - and fires - ahead of the app's own DOMContentLoaded capture.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.className = 'evil-extension'
      style.textContent = '.evil { color: red }'
      document.head.appendChild(style)
      const banner = document.createElement('div')
      banner.id = 'evil-banner'
      banner.textContent = 'injected by extension'
      document.body.appendChild(banner)
      document.body.appendChild(document.createComment('evil-ext-comment'))
    })
  })

  // Gen1 is built from a pristine dev build; the sanitizer only matters for
  // clones built from a live artifact DOM, so encrypt inside gen1.
  await page.goto(`file://${gen1Path}`)
  await page.click('#switchToEncrypt')
  await expect(page.locator('#encryptButton')).toBeVisible()
  await fillEncryptForm(page, { text: NOTE_TEXT, password: PASSWORD })
  const gen2Path = await saveGeneratedVault(page)

  const gen2Html = await readFile(gen2Path, 'utf8')
  expect(gen2Html).not.toContain('evil-extension')
  expect(gen2Html).not.toContain('evil-banner')
  expect(gen2Html).not.toContain('evil-ext-comment')

  // And the sanitized clone still works.
  await page.goto(`file://${gen2Path}`)
  await page.fill('#decryptPassword', PASSWORD)
  await page.click('#decryptButton')
  await expect(page.locator('#decryptResults pre')).toHaveText(NOTE_TEXT)
})
