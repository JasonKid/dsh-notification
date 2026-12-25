/**
 * Client notification helpers: localized titles, body selection, the
 * permission/background gate, and the per-session grouping tag.
 */
import { describe, expect, it } from 'vitest'
import {
  bodyText,
  createBrowserNotification,
  notificationTag,
  pendingNotificationTag,
  pendingTitleKey,
  shouldShow,
  titleKey,
  workspaceTitleFor,
} from '../src/client/notifier.ts'

describe('titleKey', () => {
  it('maps every reason to its title key', () => {
    expect(titleKey('completed')).toBe('notify.titleCompleted')
    expect(titleKey('error')).toBe('notify.titleError')
    expect(titleKey('aborted')).toBe('notify.titleAborted')
    expect(titleKey('blocked')).toBe('notify.titleBlocked')
    expect(titleKey('max-tokens')).toBe('notify.titleMaxTokens')
  })
})

describe('bodyText', () => {
  it('trims the reply snippet', () => {
    expect(bodyText('  done  ', 'fallback')).toBe('done')
  })

  it('falls back when the reply is empty', () => {
    expect(bodyText('   ', 'fallback')).toBe('fallback')
  })
})

describe('workspaceTitleFor', () => {
  const workspaces = [
    { title: 'Other workspace', sessionIds: ['other'] },
    { title: 'Notification workspace', sessionIds: ['session-1', 'session-2'] },
  ]

  it('uses the workspace that owns the triggering session', () => {
    expect(workspaceTitleFor('session-2', '/tmp/not-the-title', workspaces, 'fallback'))
      .toBe('Notification workspace')
  })

  it('reads the latest supplied workspace title after a rename', () => {
    const renamed = [{ title: 'Renamed workspace', sessionIds: ['session-1'] }]
    expect(workspaceTitleFor('session-1', '/tmp/old-name', renamed, 'fallback')).toBe('Renamed workspace')
  })

  it('falls back to the session directory basename on older clients', () => {
    expect(workspaceTitleFor('session-1', '/work/dsh-notification', undefined, 'fallback'))
      .toBe('dsh-notification')
    expect(workspaceTitleFor('session-1', 'C:\\work\\dsh-notification', [], 'fallback'))
      .toBe('dsh-notification')
  })

  it('keeps the localized reason when no workspace identity is available', () => {
    expect(workspaceTitleFor('session-1', undefined, [], 'DSH finished')).toBe('DSH finished')
    expect(workspaceTitleFor('session-1', undefined, [{ title: ' ', sessionIds: ['session-1'] }], 'DSH finished'))
      .toBe('DSH finished')
  })
})

describe('shouldShow', () => {
  it('requires granted permission', () => {
    expect(shouldShow('default', false, true)).toBe(false)
    expect(shouldShow('denied', false, true)).toBe(false)
    expect(shouldShow('granted', false, true)).toBe(true)
  })

  it('honors the background-only gate', () => {
    expect(shouldShow('granted', true, false, 'session-a', 'session-a')).toBe(false)
    expect(shouldShow('granted', true, true, 'session-a', 'session-a')).toBe(true)
    expect(shouldShow('granted', false, false, 'session-a', 'session-a')).toBe(true)
  })

  it('notifies for another session while DSH is visible', () => {
    expect(shouldShow('granted', true, false, 'session-a', 'session-b')).toBe(true)
    expect(shouldShow('granted', true, false, 'session-a', undefined)).toBe(true)
  })
})

describe('notificationTag', () => {
  it('namespaces the tag per session and turn', () => {
    expect(notificationTag('session-1', 3)).toBe('dsh-notification-session-1-3')
  })
})

describe('pendingNotificationTag', () => {
  it('keeps each pending interaction distinct', () => {
    expect(pendingNotificationTag('session-1', 2)).toBe('dsh-notification-pending-session-1-2')
  })
})

describe('pendingTitleKey', () => {
  it('maps each pending kind', () => {
    expect(pendingTitleKey('approval')).toBe('notify.titleApproval')
    expect(pendingTitleKey('question')).toBe('notify.titleQuestion')
    expect(pendingTitleKey('plan-review')).toBe('notify.titlePlanReview')
  })
})

describe('createBrowserNotification', () => {
  it('reports unavailable and ungranted browser surfaces', () => {
    expect(createBrowserNotification(undefined, 'test', {})).toEqual({
      ok: false,
      message: 'The Notification API is unavailable in this browser context.',
    })
    const ungranted = class { static permission = 'default' } as unknown as typeof Notification
    expect(createBrowserNotification(ungranted, 'test', {})).toEqual({
      ok: false,
      message: 'Notification permission is not granted.',
    })
  })

  it('returns the created notification', () => {
    let created: object | undefined
    const api = class {
      static permission = 'granted'
      onclick = null
      onerror = null
      constructor() { created = this }
    } as unknown as typeof Notification
    const result = createBrowserNotification(api, 'test', { body: 'body' })
    expect(result).toEqual({ ok: true, notification: created })
  })

  it('contains constructor failures', () => {
    const api = class {
      static permission = 'granted'
      constructor() { throw new Error('system notifications unavailable') }
    } as unknown as typeof Notification
    expect(createBrowserNotification(api, 'test', {})).toEqual({
      ok: false,
      message: 'system notifications unavailable',
    })
  })
})
