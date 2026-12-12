// Check that the hosted matcher (frontend/server/match.ts) gives exactly what the Python reference
// (tools/make_mock_data.py) gives, on the Impact Lab sample checks plus any scans you pass.
//
//   node tools/check_matcher.mjs <data folder> [extra scans CSV]
//
// Needs Node 22.18+ (it imports match.ts directly) and Python 3. Reads the files on this computer and
// prints only scan IDs and the names of fields that differ, never names. Exits 1 on any difference.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { matchChecks } from '../frontend/server/match.ts'

const [data, extra] = process.argv.slice(2)
if (!data) {
  console.error('Usage: node tools/check_matcher.mjs <data folder> [extra scans CSV]')
  process.exit(2)
}

function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') field += text[++i]
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') (row.push(field), (field = ''))
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) rows.push([...row, field])
  const [header, ...body] = rows
  return body.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

// The reference: make_mock_data.py on the sample checks plus the extra scans.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'matcher-'))
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
execFileSync(python, ['tools/make_mock_data.py', data, out, ...(extra ? ['--scans', extra] : [])], { stdio: ['ignore', 'ignore', 'inherit'] })
const reference = JSON.parse(fs.readFileSync(path.join(out, 'checks_' + 'review.json'), 'utf8'))
fs.rmSync(out, { recursive: true })

// The port, on the same input.
const scans = [...readCsv(path.join(data, 'p4b_check_scans.csv')), ...(extra ? readCsv(extra) : [])]
const ours = matchChecks(scans, {
  donors: readCsv(path.join(data, 'p2_constituents.csv')),
  gifts: readCsv(path.join(data, 'p2_gifts.csv')).map((g) => ({ ...g, amount: g.amount ? Number(g.amount) : null })),
  appeals: readCsv(path.join(data, 'p2_appeals.csv')),
})

const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v)

let bad = 0
if (reference.checks.length !== ours.checks.length) (bad++, console.log(`check count: ${reference.checks.length} vs ${ours.checks.length}`))
reference.checks.forEach((ref, i) => {
  const fields = Object.keys(ref).filter((k) => !same(ref[k], ours.checks[i]?.[k]))
  if (fields.length) (bad++, console.log(`${ref.scan_id}: ${fields.join(', ')}`))
})
if (!same(reference.batches, ours.batches)) (bad++, console.log('batches differ'))
const lanes = ours.checks.reduce((n, c) => ({ ...n, [c.lane]: (n[c.lane] ?? 0) + 1 }), {})
console.log(bad ? `${bad} difference(s)` : `match.ts agrees with make_mock_data.py on all ${ours.checks.length} checks`, lanes)
process.exit(bad ? 1 : 0)
