import { build } from 'vite'

// Produces dist/index.html once for the whole run, so distArtifact.spec.ts
// exercises the artifact CI actually ships - every other test only ever sees
// clones from the dev middleware's in-process build.
export default async function globalSetup(): Promise<void> {
  await build({ logLevel: 'silent' })
}
