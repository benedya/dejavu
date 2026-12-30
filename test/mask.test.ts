import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { storedZip } from '../src/browser.js'
import { masker, maskFiles, readZip, secretsFor } from '../src/mask.js'
import { assertAllowed } from '../src/remote.js'
import type { Journey } from '../src/types/journey.js'

describe('masking', () => {
  it('masks a secret as written, inside JSON and inside a URL', () => {
    const mask = masker(['p4ss"word', 'a b&c'])
    expect(mask('typed p4ss"word, sent {"password":"p4ss\\"word"}, then ?q=a%20b%26c')).toBe(
      'typed ***, sent {"password":"***"}, then ?q=***',
    )
    expect(masker(['abc'])('abc')).toBe('abc')
  })

  it('masks secrets in text files and inside zips', () => {
    const folder = mkdtempSync(join(tmpdir(), 'dejavu-mask-'))
    writeFileSync(join(folder, 'log.txt'), 'password=hunter22')
    writeFileSync(join(folder, 'trace.zip'), storedZip([['trace.trace', Buffer.from('{"text":"hunter22"}')]]))
    expect(maskFiles(folder, masker(['hunter22']))).toEqual([])
    expect(readFileSync(join(folder, 'log.txt'), 'utf8')).toBe('password=***')
    expect(readZip(readFileSync(join(folder, 'trace.zip')))![0]![1].toString()).toBe('{"text":"***"}')
  })

  it('reads a compressed zip', () => {
    const data = Buffer.from('hello hello hello')
    const deflated = deflateRawSync(data)
    const zip = storedZip([['a.txt', deflated]])
    // Mark the entry as deflated, with its real size, in both headers.
    zip.writeUInt16LE(8, 8)
    const central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    zip.writeUInt16LE(8, central + 10)
    zip.writeUInt32LE(data.length, central + 24)
    expect(readZip(zip)![0]![1].toString()).toBe('hello hello hello')
  })
})

describe('what is secret', () => {
  const journey = {
    steps: [
      {
        name: 'Sign in',
        do: [
          { goto: '${env.APP_URL}/login' },
          { fill: { label: 'Email', value: '${env.BUYER_EMAIL}' } },
          { fill: { label: 'Password', value: '${env.BUYER_PASSWORD}' } },
        ],
      },
    ],
  } as unknown as Journey
  const env = {
    APP_URL: 'http://localhost:3000',
    BUYER_EMAIL: 'ada@shop.test',
    BUYER_PASSWORD: 'pw-1234',
    COUPON: 'WELCOME10',
  }

  it('hides what a journey types and what dejavu/.env holds, but not addresses', () => {
    expect(secretsFor(journey, ['COUPON'], env).sort()).toEqual(['WELCOME10', 'ada@shop.test', 'pw-1234'])
  })

  it('lets a journey from the side panel use only the names in dejavu/.env', () => {
    expect(() => assertAllowed(journey, ['BUYER_EMAIL', 'BUYER_PASSWORD'])).toThrow(
      '${env.APP_URL} is not allowed here',
    )
    const signIn = { name: 'J', steps: [{ ...journey.steps[0]!, do: journey.steps[0]!.do!.slice(1) }] } as Journey
    expect(() => assertAllowed(signIn, ['BUYER_EMAIL', 'BUYER_PASSWORD'])).not.toThrow()
  })
})
