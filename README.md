```
 ██████╗███████╗██╗     ███████╗██████╗ ███████╗ ██████╗██████╗ ██╗   ██╗██████╗ ████████╗
██╔════╝██╔════╝██║     ██╔════╝██╔══██╗██╔════╝██╔════╝██╔══██╗╚██╗ ██╔╝██╔══██╗╚══██╔══╝
╚█████╗ █████╗  ██║     █████╗  ██║  ██║█████╗  ██║     ██████╔╝ ╚████╔╝ ██████╔╝   ██║
 ╚═══██╗██╔══╝  ██║     ██╔══╝  ██║  ██║██╔══╝  ██║     ██╔══██╗  ╚██╔╝  ██╔═══╝    ██║
██████╔╝███████╗███████╗██║     ██████╔╝███████╗╚██████╗██║  ██║   ██║   ██║        ██║
╚═════╝ ╚══════╝╚══════╝╚═╝     ╚═════╝ ╚══════╝ ╚═════╝╚═╝  ╚═╝   ╚═╝   ╚═╝        ╚═╝

   📄 file  ──▶  🔒 encrypt  ──▶  📦 Self.html  ──▶  🔓 password  ──▶  📄 file
              (age · scrypt)      send it          in any browser     back out

              everything runs in the browser · zero servers · zero network
```

# SelfDecrypt

SelfDecrypt encrypts a file in your browser and packages it into a single, self-contained
`SelfDecrypt.html`. Send that one HTML file to someone, and all they need to open it is a web
browser, no app to install, no account, no server. They enter the password you shared out of
band, and the original file downloads back out.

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
  `<script type="application/json" id="payload">` holding `{ filename, ciphertext }`. If it finds
  one it shows the decrypt UI, otherwise it shows the encrypt UI. Encrypting a file serializes the
  page's own HTML (payload stripped first) and inserts a fresh payload block before `</body>`, so
  every generated file is a full copy of the tool. The `<` character is JSON-escaped to `\u003c`, so
  an adversarial filename can never break out of the payload script tag.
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
2. Pick a file and enter a password.
3. Download the generated `SelfDecrypt.html`.
4. Send that file to your recipient, and share the password through a separate channel.
5. The recipient opens `SelfDecrypt.html` in any browser, enters the password, and gets the
   original file back.

## Development

```bash
npm install
npm run dev     # start the authoring app with HMR
npm test        # run the vitest suite
npm run build   # produce the single-file dist/index.html
```
