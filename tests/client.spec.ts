// @vitest-environment jsdom
/**
 * Client composition regression: lazy historical projections stay silent, then
 * a real advance constructs exactly one Notification with the owning workspace
 * title and the new turn's reply.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { apply } from '../src/client/index.ts'
import type { NotificationProjectionValue } from '../src/contract.ts'
import { fmt, zh } from '../src/client/locales.ts'

interface CreatedNotification {
  readonly title: string
  readonly options: NotificationOptions
}

const t = (key: string, params?: Record<string, string>): string => fmt(zh[key] ?? key, params)

function projection(turn: number, body: string, activeTurn = 0): NotificationProjectionValue {
  return { turn, reason: 'completed', body, tools: [], activeTurn }
}

function harness(initial: NotificationProjectionValue | undefined) {
  let current = initial
  let running = false
  let workspaceTitle = 'Original workspace'
  const listeners = new Set<() => void>()
  const disposers: Array<() => void> = []
  const list = {
    getSnapshot: () => ({
      ids: ['session-1'],
      byId: {
        'session-1': {
          id: 'session-1',
          title: 'Session title',
          displayTitle: 'Session title',
          cwd: '/work/directory-fallback',
          running,
          ...(current === undefined ? {} : { projectionValues: { notification: current } }),
        },
      },
      current: 'another-session',
    }),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
  const ctx = {
    locale: {
      register: () => () => {},
      bind: () => t,
    },
    slots: {
      inject: () => {},
      register: () => {},
    },
    get: (name: string) => {
      if (name === 'sessions') return { list }
      if (name === 'workspaces') {
        return {
          list: {
            getSnapshot: () => ({
              items: [{ title: workspaceTitle, sessionIds: ['session-1'] }],
            }),
          },
        }
      }
      return undefined
    },
    on: () => () => {},
    effect: (callback: () => void | (() => void)) => {
      const dispose = callback()
      if (dispose !== undefined) disposers.push(dispose)
    },
  } as unknown as ClientContext

  apply(ctx)

  return {
    emit() {
      for (const listener of listeners) listener()
    },
    setProjection(next: NotificationProjectionValue | undefined) {
      current = next
      for (const listener of listeners) listener()
    },
    setRunning(next: boolean) {
      running = next
      for (const listener of listeners) listener()
    },
    renameWorkspace(title: string) {
      workspaceTitle = title
    },
    dispose() {
      for (const dispose of disposers.reverse()) dispose()
    },
  }
}

describe('notification client composition', () => {
  let created: CreatedNotification[]

  beforeEach(() => {
    created = []
    const storage = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value) },
      removeItem: (key: string) => { storage.delete(key) },
      clear: () => { storage.clear() },
    })
    localStorage.clear()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    class FakeNotification {
      static readonly permission = 'granted'
      onclick: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(title: string, options: NotificationOptions) {
        created.push({ title, options })
      }
    }
    vi.stubGlobal('Notification', FakeNotification)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('does not notify for lazy history, then uses the current workspace and fresh reply', () => {
    const client = harness(undefined)
    client.emit()
    client.setProjection(projection(7, 'historical reply'))
    expect(created).toEqual([])

    client.renameWorkspace('Renamed workspace')
    client.setProjection(projection(8, 'fresh reply'))
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      title: 'Renamed workspace',
      options: { body: 'fresh reply', tag: 'dsh-notification-session-1-8' },
    })

    client.setProjection(projection(8, 'fresh reply'))
    expect(created).toHaveLength(1)
    client.dispose()
  })

  it('still notifies for a real first turn after the explicit turn-zero baseline', () => {
    const client = harness(projection(0, ''))
    client.emit()
    client.setProjection(projection(1, 'first reply'))
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ title: 'Original workspace', options: { body: 'first reply' } })
    client.dispose()
  })

  it('notifies when a session observed running completes before its projection loads', () => {
    const client = harness(undefined)
    client.setRunning(true)
    client.setRunning(false)
    expect(created).toEqual([])

    client.setProjection(projection(4, 'watched reply'))
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ title: 'Original workspace', options: { body: 'watched reply' } })
    client.dispose()
  })

  it('notifies once when the first completion projection arrives during running', () => {
    const client = harness(undefined)
    client.setRunning(true)
    client.setProjection(projection(4, 'watched reply'))
    expect(created).toHaveLength(1)

    client.setRunning(false)
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ title: 'Original workspace', options: { body: 'watched reply' } })
    client.dispose()
  })

  it('uses the latest projection when history and completion both arrive before idle', () => {
    const client = harness(undefined)
    client.setRunning(true)
    client.setProjection(projection(3, 'previous reply', 4))
    client.setProjection(projection(4, 'new reply'))
    expect(created).toHaveLength(1)

    client.setRunning(false)
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ title: 'Original workspace', options: { body: 'new reply' } })
    client.dispose()
  })

  it('suppresses a late historical baseline when idle precedes the new projection', () => {
    const client = harness(undefined)
    client.setRunning(true)
    client.setProjection(projection(3, 'previous reply', 4))
    client.setRunning(false)
    expect(created).toEqual([])

    client.setProjection(projection(4, 'new reply'))
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ title: 'Original workspace', options: { body: 'new reply' } })
    client.dispose()
  })
})
