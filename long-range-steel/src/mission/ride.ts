// The rules of a timed ride: who may be shot when, and what wins or fails it. No drawing, no physics.
// Ported from the reference logic written with the level; `tests/mission.test.ts` holds its checks.
export interface RideEvent { id: string; name: string; primary: boolean; cueMs: number; startMs: number; endMs: number; view: string; exit: string; audio: string }
export interface Level { missionId: string; durationMs: number; rules: { primaryId: string; unlockOnWin: string }; events: RideEvent[] }
export type Result = 'hit' | 'miss' | 'expired';
export type Status = 'riding' | 'won' | 'failed';
export interface RideState { elapsed: number; status: Status; results: Record<string, Result>; cue: string | null; active: string | null; optionalHits: number }

export function makeRide(level: Level) {
  const events = level.events, results: Record<string, Result> = {};
  let elapsed = 0, status: Status = 'riding';
  /** The one target that can be shot at this moment. */
  const active = (ms = elapsed) => events.find(e => !results[e.id] && e.startMs <= ms && ms < e.endMs);
  const state = (): RideState => ({
    elapsed, status, results: { ...results },
    cue: status === 'riding' ? events.find(e => !results[e.id] && elapsed >= e.cueMs && elapsed < e.startMs)?.id ?? null : null,
    active: status === 'riding' ? active()?.id ?? null : null,
    optionalHits: events.filter(e => !e.primary && results[e.id] === 'hit').length,
  });
  /** @param ms gameplay milliseconds since the doors closed; never earlier than the last call. */
  function advance(ms: number): RideState {
    if (!Number.isFinite(ms) || ms < elapsed) throw new Error('Use nondecreasing gameplay milliseconds');
    if (status !== 'riding') return state();
    elapsed = Math.min(ms, level.durationMs);
    for (const e of events) if (!results[e.id] && elapsed >= e.endMs) {
      results[e.id] = 'expired';
      if (e.primary) { elapsed = e.endMs; status = 'failed'; return state(); }
    }
    if (elapsed >= level.durationMs) status = results[level.rules.primaryId] === 'hit' ? 'won' : 'failed';
    return state();
  }
  /** One shot at the active target: it is settled, hit or miss. A shot with no target in its window changes nothing. */
  function fire(ms: number, hitId: string | null): RideState {
    advance(ms);
    const e = active();
    if (!e || status !== 'riding') return state();
    results[e.id] = e.id === hitId ? 'hit' : 'miss';
    if (e.primary && e.id !== hitId) status = 'failed';
    return state();
  }
  /**
   * A man was hit, in his window or before it: men are in the world all ride, and a bullet that finds one early counts.
   * After his window it is too late: that chance is already recorded as gone.
   */
  function strike(ms: number, id: string): RideState {
    advance(ms);
    if (status === 'riding' && !results[id] && events.some(e => e.id === id)) results[id] = 'hit';
    return state();
  }
  return { advance, fire, strike, state, active };
}
