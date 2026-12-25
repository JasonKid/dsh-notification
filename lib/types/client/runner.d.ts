/**
 * The completion runner's pure decision: one session's list facts + the current
 * settings → an optional notification plan. The host `notification` projection
 * supplies the turn reason, reply text, and tool names; the `title` projection
 * is the fallback when the notification projection has not landed yet. Browser
 * reads (permission, visibility) and the Notification construction stay in the
 * plugin body.
 */
import type { NotificationProjectionValue, NotificationReason, NotificationSettings, PendingKind } from '../contract.ts';
/** Live activity surrounding one projection observation. */
export interface ProjectionActivity {
    /** A running frame was observed in this connection before a concrete projection arrived. */
    readonly observedRunning: boolean;
}
/**
 * Fold one session's projection-turn observation: the first concrete value
 * normally seeds the baseline (never fires), and any later advance means the
 * host projection has landed for a NEW completed turn. One exception covers a
 * session this connection already saw running: its first concrete positive
 * turn is fresh only when the Host also reports activeTurn=0 (no open turn).
 * A historical baseline loaded during a newer open turn carries that open turn
 * in activeTurn and therefore seeds silently. An absent projection leaves the
 * baseline untouched: it means "not loaded", not turn 0, so idle history never
 * fires.
 * @param prevTurn - the turn last observed for the session (undefined = no concrete value yet).
 * @param projection - the current host projection value (absent = not loaded).
 * @param activity - running evidence observed within this connection generation.
 * @returns the turn baseline to commit (if any) and whether it is a fresh completion.
 */
export declare function projectionAdvance(prevTurn: number | undefined, projection: NotificationProjectionValue | undefined, activity?: ProjectionActivity): {
    nextTurn: number | undefined;
    fresh: boolean;
};
/** A decided notification ready to surface. */
export interface NotificationPlan {
    readonly reason: NotificationReason;
    readonly body: string;
    readonly tag: string;
}
/**
 * Decide one completed session's notification, free of any browser read.
 * @param sessionId - the completed session.
 * @param origin - the session's durable origin (subagents are skipped).
 * @param title - the session's durable title (absent until the host projects one).
 * @param projection - the host `notification` projection value.
 * @param settings - the live client settings.
 * @returns the plan, or null when this completion must not notify.
 */
export declare function notificationFor(sessionId: string, origin: string | undefined, title: string | undefined, projection: NotificationProjectionValue | undefined, settings: NotificationSettings): NotificationPlan | null;
/** Fold one session's pending-interaction state and detect a fresh wait. */
export declare function pendingAdvance(prev: {
    kind: PendingKind | undefined;
} | undefined, kind: PendingKind | undefined): {
    kind: PendingKind | undefined;
    fresh: boolean;
};
/** A decided pending-interaction notification. */
export interface PendingNotificationPlan {
    readonly kind: PendingKind;
    readonly body: string;
    readonly tag: string;
}
/** Decide one pending interaction without reading browser state. */
export declare function pendingNotificationFor(sessionId: string, origin: string | undefined, title: string | undefined, kind: PendingKind, sequence: number, settings: NotificationSettings): PendingNotificationPlan | null;
