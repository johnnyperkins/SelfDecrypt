```
 ██████╗███████╗██╗     ███████╗██████╗ ███████╗ ██████╗██████╗ ██╗   ██╗██████╗ ████████╗
██╔════╝██╔════╝██║     ██╔════╝██╔══██╗██╔════╝██╔════╝██╔══██╗╚██╗ ██╔╝██╔══██╗╚══██╔══╝
╚█████╗ █████╗  ██║     █████╗  ██║  ██║█████╗  ██║     ██████╔╝ ╚████╔╝ ██████╔╝   ██║
 ╚═══██╗██╔══╝  ██║     ██╔══╝  ██║  ██║██╔══╝  ██║     ██╔══██╗  ╚██╔╝  ██╔═══╝    ██║
██████╔╝███████╗███████╗██║     ██████╔╝███████╗╚██████╗██║  ██║   ██║   ██║        ██║
╚═════╝ ╚══════╝╚══════╝╚═╝     ╚═════╝ ╚══════╝ ╚═════╝╚═╝  ╚═╝   ╚═╝   ╚═╝        ╚═╝

   📄 file  ──▶  🔒 encrypt  ──▶  📦  SelfDecrypt.html  ──▶  🔓 password  ──▶  📄 file

              everything runs in the browser · zero servers · zero network
```

# SelfDecrypt

**Turn files and text notes into a password-protected, self-decrypting HTML file.** Add one or
more files, an optional text note, or both, enter a password, get a single `SelfDecrypt.html` that
carries both the ciphertext and the decryption app. Email it, Slack it, put it on a USB stick. The
recipient opens it in any browser, types the password, and the original contents fall back out. No
app to install, no account, no server, no upload.

**[Try it](https://johnnyperkins.github.io/SelfDecrypt/)**, or grab the
[latest single-file build](https://github.com/johnnyperkins/SelfDecrypt/releases/latest) and use it
offline.

Good for: sharing passwords with non-technical people, digital-inheritance and emergency
instructions, 2FA recovery codes, or password-protecting sensitive documents without installing
PGP, 7-Zip, or anything else.

## How it works

- **Format:** [age](https://age-encryption.org/) passphrase encryption, via the
  [`age-encryption`](https://www.npmjs.com/package/age-encryption) library
  ([typage](https://github.com/FiloSottile/typage)). age is a simple, modern encryption format with
  no config knobs and no legacy footguns. Its TypeScript implementation is written and maintained by
  [Filippo Valsorda](https://filippo.io/), the cryptographer who maintains the Go standard library's
  cryptography and led Google's Go Security team. It depends only on the widely-used, audited
  [noble](https://paulmillr.com/noble/) cryptography libraries and uses the browser's native Web
  Crypto API where available, so nothing is hand-rolled.
- **Key derivation:** scrypt derives the encryption key from your password, deliberately slow to
  resist brute-force guessing.
- **Cipher:** ChaCha20-Poly1305 AEAD provides authenticated encryption, so tampered ciphertext is
  rejected rather than silently decrypted.
- **Fully client-side:** encryption happens entirely in your browser. The generated
  `SelfDecrypt.html` embeds the ciphertext inline and makes **zero network requests**, decryption
  also runs entirely in the recipient's browser.
- **Self-cloning:** there is only one app. On load it looks for an embedded
  `<script type="application/json" id="payload">` holding `{ version, ciphertext }`. If it finds
  one it shows the decrypt UI, otherwise it shows the encrypt UI. Encrypting serializes the
  page's own HTML (payload stripped first) and inserts a fresh payload block before `</body>`, so
  every generated file is a full copy of the tool. File names and the text note live inside the
  encrypted container, so the page source leaks no metadata about the contents. The `<` character
  is JSON-escaped to `\u003c`, so
  the payload can never break out of its script tag.
- **Mode toggle and blank copy:** because each generated file is the whole app, a payload-bearing
  clone can switch to encrypt mode ("Encrypt a file instead") and back, and the encrypt UI offers a
  "Download blank copy of this app" link that saves a payload-free `SelfDecrypt-app.html` for offline
  self-distribution.
- **Dev parity:** the production build inlines everything into one file, so a built page can clone
  itself directly. `npm run dev` serves un-inlined scripts, so a dev-only `/__self.html` middleware
  runs the single-file build in-process and hands it back, letting `npm run dev` produce working
  clones too.

## Usage

1. Open the app: <https://johnnyperkins.github.io/SelfDecrypt/>
2. Add one or more files, write an optional text note, and enter a password.
3. Download the generated `SelfDecrypt.html`.
4. Send that file to your recipient, and share the password through a separate channel.
5. The recipient opens `SelfDecrypt.html` in any browser, enters the password, and gets the
   note and files back. A vault holding a single file downloads it immediately.

Prefer the command line? The embedded ciphertext is a standard age file: pull the base64 payload
out of the HTML and feed it to [`age --decrypt`](https://github.com/FiloSottile/age). The
decrypted output is a small length-prefixed container holding the files and note.

## FAQ

**Is it safe to send the HTML file over email or chat?**
Yes, that's the point. Without the password, an attacker faces scrypt key derivation and
authenticated ChaCha20-Poly1305. Just share the password through a different channel than the file.

**Does it work offline?**
Completely. Zero network requests in either direction.

**Is there a file size limit?**
JavaScript engines cap strings around 512 MB and the ciphertext is base64-encoded into one HTML
document, so files up to a few hundred megabytes work. Your movie collection does not.

**Why age instead of AES-GCM / PBKDF2 like similar tools?**
age is a scrutinized, standardized format maintained by professional cryptographers, its scrypt
KDF is memory-hard (stronger against GPU cracking than PBKDF2), and your files stay recoverable
with the independent `age` CLI forever.

## Development

```bash
npm install
npm run dev       # start the authoring app with HMR
npm test          # vitest suite
npm run test:e2e  # playwright e2e suite
npm run build     # produce the single-file dist/index.html
```
