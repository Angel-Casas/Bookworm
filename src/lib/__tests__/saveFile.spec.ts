import { describe, expect, it } from 'vitest'
import { isAppleTouchDevice, shouldShareFile } from '../saveFile'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

describe('saving a file', () => {
  it('knows an iPhone, and an iPad that calls itself a Mac', () => {
    expect(isAppleTouchDevice({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe(true)
    expect(isAppleTouchDevice({ userAgent: MAC, maxTouchPoints: 5 })).toBe(true)
    expect(isAppleTouchDevice({ userAgent: MAC, maxTouchPoints: 0 })).toBe(false)
    expect(isAppleTouchDevice({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe(false)
  })

  it('uses the share sheet only on Apple touch devices that can share files', () => {
    expect(shouldShareFile({ userAgent: IPHONE, maxTouchPoints: 5, canShareFiles: true })).toBe(
      true,
    )
    expect(shouldShareFile({ userAgent: IPHONE, maxTouchPoints: 5, canShareFiles: false })).toBe(
      false,
    )
    expect(shouldShareFile({ userAgent: MAC, maxTouchPoints: 0, canShareFiles: true })).toBe(false)
    expect(shouldShareFile({ userAgent: ANDROID, maxTouchPoints: 5, canShareFiles: true })).toBe(
      false,
    )
  })
})
