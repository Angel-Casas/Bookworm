import { describe, expect, it } from 'vitest'
import { DAY_MS, backupNudge, shelfTimes, type BackupNudgeInput } from '../backupNudge'

const NOW = 1_800_000_000_000
const base: BackupNudgeInput = {
  persisted: false,
  bookCount: 3,
  oldestAddedAt: NOW - 10 * DAY_MS,
  lastChangeAt: NOW - DAY_MS,
  lastBackupAt: null,
  dismissedAt: null,
  now: NOW,
}

describe('backupNudge', () => {
  it('says nothing about an empty shelf', () => {
    expect(backupNudge({ ...base, bookCount: 0, oldestAddedAt: null })).toBe('none')
  })
  it('never speaks in the first day', () => {
    expect(backupNudge({ ...base, oldestAddedAt: NOW - DAY_MS / 2 })).toBe('none')
  })
  it('asks for a first backup when the browser may clear the shelf', () => {
    expect(backupNudge(base)).toBe('never')
  })
  it('lets persisted storage wait a week for the first backup', () => {
    expect(backupNudge({ ...base, persisted: true, oldestAddedAt: NOW - 3 * DAY_MS })).toBe('none')
    expect(backupNudge({ ...base, persisted: true, oldestAddedAt: NOW - 8 * DAY_MS })).toBe('never')
  })
  it('honours "not now" for two weeks, then asks again', () => {
    expect(backupNudge({ ...base, dismissedAt: NOW - 13 * DAY_MS })).toBe('none')
    expect(backupNudge({ ...base, dismissedAt: NOW - 15 * DAY_MS })).toBe('never')
  })
  it('stays quiet after a recent backup', () => {
    expect(backupNudge({ ...base, lastBackupAt: NOW - 5 * DAY_MS })).toBe('none')
  })
  it('suggests a fresh one when an old backup has been overtaken by changes', () => {
    expect(
      backupNudge({ ...base, lastBackupAt: NOW - 31 * DAY_MS, lastChangeAt: NOW - DAY_MS }),
    ).toBe('stale')
  })
  it('does not ask again when nothing changed since an old backup', () => {
    expect(
      backupNudge({ ...base, lastBackupAt: NOW - 31 * DAY_MS, lastChangeAt: NOW - 40 * DAY_MS }),
    ).toBe('none')
  })
  it('gives persisted storage longer before a backup is stale', () => {
    const old = { ...base, persisted: true, lastBackupAt: NOW - 45 * DAY_MS }
    expect(backupNudge(old)).toBe('none')
    expect(backupNudge({ ...old, lastBackupAt: NOW - 61 * DAY_MS })).toBe('stale')
  })
})

describe('shelfTimes', () => {
  it('reads the oldest addition and the latest change', () => {
    expect(
      shelfTimes([
        { addedAt: 100, lastOpenedAt: null },
        { addedAt: 50, lastOpenedAt: 400 },
        { addedAt: 300 },
      ]),
    ).toEqual({ oldestAddedAt: 50, lastChangeAt: 400 })
  })
  it('has nothing to say about no books', () => {
    expect(shelfTimes([])).toEqual({ oldestAddedAt: null, lastChangeAt: null })
  })
})
