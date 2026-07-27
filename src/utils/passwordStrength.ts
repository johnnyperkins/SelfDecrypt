// Once a vault is emailed or hosted, the attacker holds the file and can guess
// offline forever. age's scrypt work factor buys roughly 20 bits against that,
// so everything else rests on the password - and the encrypt form is the only
// moment the user gets to make that choice.
//
// The estimate below is deliberately crude: bits = length x log2(charset). It
// treats "Password1!" as strong because it cannot know the word is common, so
// the copy never promises safety, only flags what is clearly too little. A
// real estimator (zxcvbn and friends) is several hundred kilobytes, which in a
// tool whose whole shape is one self-contained file is the wrong trade.

export type StrengthLevel = 'weak' | 'fair' | 'strong'

export const STRENGTH_MESSAGES: Record<StrengthLevel, string> = {
  weak: 'Weak - anyone who gets this file can guess it offline. Use a longer passphrase.',
  fair: 'Fair - add length, or a few unrelated words, to be safe.',
  // Hedged on purpose: length alone cannot tell a passphrase from a quote.
  strong: 'Strong - as long as it is not a phrase someone could guess.',
}

// Everything non-alphanumeric - punctuation, spaces, anything outside ASCII -
// counts once at a conservative size rather than guessing at the real alphabet.
const CHARSET_SIZE = (password: string): number =>
  (/[a-z]/.test(password) ? 26 : 0) +
  (/[A-Z]/.test(password) ? 26 : 0) +
  (/[0-9]/.test(password) ? 10 : 0) +
  (/[^a-zA-Z0-9]/.test(password) ? 33 : 0)

// Padded well above the bits that would actually be needed, because the
// estimate runs optimistic: "correct horse" scores 76 bits here and is worth
// maybe 22. The padding costs a genuinely random 16-character password the
// "strong" label it deserves, which is the right direction to be wrong in -
// underselling a good password nudges toward a better one, overselling a bad
// one is the failure that matters.
const FAIR_BITS = 60
const STRONG_BITS = 100

export const assessPassword = (password: string): StrengthLevel => {
  const bits =
    password === '' ? 0 : password.length * Math.log2(CHARSET_SIZE(password))

  if (bits < FAIR_BITS) {
    return 'weak'
  }
  return bits < STRONG_BITS ? 'fair' : 'strong'
}
