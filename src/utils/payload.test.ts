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
    const payload: Payload = { filename: 'a.txt', ciphertext: 'AAAA' }
    const script = serializePayloadScript(payload)
    const result = parsePayloadJson(readJsonFromScript(script))
    expect(result).toEqual({ kind: 'present', payload })
  })

  it('escapes < so an adversarial filename cannot break out of the script tag', () => {
    const payload: Payload = {
      filename: '</script><script>alert(1)</script>.txt',
      ciphertext: 'AAAA',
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

  it('reports corrupt when a field is missing', () => {
    expect(parsePayloadJson('{"filename":"a.txt"}')).toEqual({
      kind: 'corrupt',
    })
  })

  it('reports corrupt when a field is the wrong type', () => {
    expect(parsePayloadJson('{"filename":"a.txt","ciphertext":123}')).toEqual({
      kind: 'corrupt',
    })
  })

  it('reports corrupt for a non-object payload', () => {
    expect(parsePayloadJson('"just a string"')).toEqual({ kind: 'corrupt' })
    expect(parsePayloadJson('null')).toEqual({ kind: 'corrupt' })
  })

  it('round-trips a large multi-MB ciphertext', () => {
    const payload: Payload = {
      filename: 'big.bin',
      ciphertext: 'a'.repeat(3 * 1024 * 1024),
    }
    const script = serializePayloadScript(payload)
    const result = parsePayloadJson(readJsonFromScript(script))
    expect(result).toEqual({ kind: 'present', payload })
  })
})
