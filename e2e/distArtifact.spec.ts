import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  NOTE_TEXT,
  PASSWORD,
  fillEncryptForm,
  saveGeneratedVault,
} from './helpers'

// The rest of the suite runs against the dev server, whose clones come from
// an in-process build with slightly different plumbing (configFile: false,
// write: false). This is the only test that opens the dist/index.html that
// `vite build` writes and CI deploys - built once in globalSetup.
test('the shipped build artifact encrypts and decrypts standalone', async ({
  page,
}) => {
  await page.goto(`file://${resolve('dist/index.html')}`)

  await fillEncryptForm(page, { text: NOTE_TEXT, password: PASSWORD })
  const vaultPath = await saveGeneratedVault(page)

  await page.goto(`file://${vaultPath}`)
  await page.fill('#decryptPassword', PASSWORD)
  await page.click('#decryptButton')
  await expect(page.locator('#decryptResults pre')).toHaveText(NOTE_TEXT)
})
