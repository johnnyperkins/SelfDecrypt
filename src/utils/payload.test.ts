import { describe, expect, it } from 'vitest'
import {
  type Payload,
  parsePayloadJson,
  serializePayloadScript,
} from './payload'

const readJsonFromScript = (script: string): string => {
  const open = script.indexOf('>') + 1
  const close = script.lastIndexOf('</')
  return script.slice(open, close)
}

describe('serializePayloadScript / parsePayloadJson', () => {
  it('round-trips a simple payload', () => {
    const payload: Payload = { version: 2, ciphertext: 'AAAA' }
    const script = serializePayloadScript(payload)
    const result = parsePayloadJson(readJsonFromScript(script))
    expect(result).toEqual({ kind: 'present', payload })
  })

  it('escapes < so adversarial ciphertext cannot break out of the script tag', () => {
    const payload: Payload = {
      version: 2,
      ciphertext: '</script><script>alert(1)</script>',
    }
    const script = serializePayloadScript(payload)
    const json = readJsonFromScript(script)
    expect(json.includes('</script')).toBe(false)
    expect(json.includes('<')).toBe(false)
    const result = parsePayloadJson(json)
    expect(result).toEqual({ kind: 'present', payload })
  })

  it('reports corrupt on invalid JSON', () => {
    expect(parsePayloadJson('{not json')).toEqual({ kind: 'corrupt' })
  })

  it('reports corrupt when version is missing', () => {
    expect(parsePayloadJson('{"ciphertext":"AAAA"}')).toEqual({
      kind: 'corrupt',
    })
  })

  it('reports corrupt when version is not 2', () => {
    expect(parsePayloadJson('{"version":1,"ciphertext":"AAAA"}')).toEqual({
      kind: 'corrupt',
    })
    expect(parsePayloadJson('{"version":"2","ciphertext":"AAAA"}')).toEqual({
      kind: 'corrupt',
    })
  })

  it('reports a newer version as unsupported, not corrupt', () => {
    // The data is intact and the reader is stale - the opposite situation to
    // corruption, and the opposite advice to give the person holding the file.
    expect(parsePayloadJson('{"version":3,"ciphertext":"AAAA"}')).toEqual({
      kind: 'unsupported',
      version: 3,
    })
  })

  it('still reports an older version as corrupt', () => {
    // v1 was never released as a payload format, so a v1 block means damage
    // or tampering rather than a file from the future.
    expect(parsePayloadJson('{"version":1,"ciphertext":"AAAA"}')).toEqual({
      kind: 'corrupt',
    })
  })

  it('reports corrupt when ciphertext is missing', () => {
    expect(parsePayloadJson('{"version":2}')).toEqual({ kind: 'corrupt' })
  })

  it('reports corrupt when ciphertext is the wrong type', () => {
    expect(parsePayloadJson('{"version":2,"ciphertext":123}')).toEqual({
      kind: 'corrupt',
    })
  })

  it('reports corrupt for a non-object payload', () => {
    expect(parsePayloadJson('"just a string"')).toEqual({ kind: 'corrupt' })
    expect(parsePayloadJson('null')).toEqual({ kind: 'corrupt' })
  })

  it('round-trips a large multi-MB ciphertext', () => {
    const payload: Payload = {
      version: 2,
      ciphertext: 'a'.repeat(3 * 1024 * 1024),
    }
    const script = serializePayloadScript(payload)
    const result = parsePayloadJson(readJsonFromScript(script))
    expect(result).toEqual({ kind: 'present', payload })
  })
})
