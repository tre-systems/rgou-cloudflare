import { z } from 'zod';
import { getModeConfiguration } from './game-mode';
import {
  MAX_GAME_HISTORY,
  OpponentModeSchema,
  ParticipantSchema,
  type GameState,
  type OpponentMode,
  type Player,
  type WatchMatchup,
} from './types';

export const GameUsageModeSchema = OpponentModeSchema;
export type GameUsageMode = OpponentMode;
const OPT_OUT_KEY = 'rgou-analytics-optout';
const AUTOMATED_USER_AGENT =
  /bot|crawler|spider|headlesschrome|lighthouse|pagespeed|claude|electron/i;

const UsageContextSchema = z.object({
  mode: GameUsageModeSchema,
  player1: ParticipantSchema,
  player2: ParticipantSchema,
  startedBy: z.enum(['player1', 'player2']),
});

const UsageEventSchema = z.discriminatedUnion('event', [
  UsageContextSchema.extend({ event: z.literal('game_started') }).strict(),
  UsageContextSchema.extend({
    event: z.literal('game_completed'),
    winner: z.enum(['player1', 'player2']),
    moves: z.number().int().min(0).max(MAX_GAME_HISTORY),
    durationMs: z.number().int().min(0).max(86_400_000),
  }).strict(),
]);

export type UsageEvent = z.infer<typeof UsageEventSchema>;
type GameStartedUsageEvent = Extract<UsageEvent, { event: 'game_started' }>;
type GameCompletedUsageEvent = Extract<UsageEvent, { event: 'game_completed' }>;

function context(mode: GameUsageMode, startedBy: Player, watchMatchup?: WatchMatchup) {
  const [player1, player2] = getModeConfiguration(mode, watchMatchup).participants;
  return { mode, player1, player2, startedBy };
}

export function gameStartedUsage(
  mode: GameUsageMode,
  startedBy: Player,
  watchMatchup?: WatchMatchup
): GameStartedUsageEvent {
  return { event: 'game_started', ...context(mode, startedBy, watchMatchup) };
}

export function gameCompletedUsage(
  mode: GameUsageMode,
  state: GameState,
  startedBy: Player = state.history[0]?.player ?? state.currentPlayer,
  watchMatchup?: WatchMatchup
): GameCompletedUsageEvent {
  if (!state.winner) throw new Error('A completed game must have a winner');
  const durationMs = Math.min(
    86_400_000,
    Math.max(0, Date.now() - (state.startTime ?? Date.now()))
  );
  return {
    event: 'game_completed',
    ...context(mode, startedBy, watchMatchup),
    winner: state.winner,
    moves: Math.min(MAX_GAME_HISTORY, state.history.length),
    durationMs,
  };
}

export function parseUsageEvent(value: unknown): UsageEvent | null {
  return UsageEventSchema.safeParse(value).data ?? null;
}

export function usageDataPoint(event: UsageEvent) {
  return {
    indexes: ['rgou'],
    blobs: [
      event.event,
      event.mode,
      event.player1,
      event.player2,
      event.startedBy,
      event.event === 'game_completed' ? event.winner : '',
      '',
      '',
      '3',
    ],
    doubles: [
      1,
      event.event === 'game_completed' ? event.moves : 0,
      event.event === 'game_completed' ? event.durationMs : 0,
    ],
  };
}

let saveFailed = false;

export function usageChoice() {
  if (typeof window === 'undefined' || saveFailed) return 'unavailable';
  if (new URLSearchParams(window.location.search).get('telemetry') === 'off') return 'blocked';
  if (
    navigator.doNotTrack === '1' ||
    ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)
  )
    return 'blocked';
  try {
    return localStorage.getItem(OPT_OUT_KEY) === '1' ? 'off' : 'on';
  } catch {
    return 'unavailable';
  }
}

export function setUsageChoice(enabled: boolean) {
  const state = usageChoice();
  if (state !== 'on' && state !== 'off') return;
  try {
    if (enabled) localStorage.removeItem(OPT_OUT_KEY);
    else localStorage.setItem(OPT_OUT_KEY, '1');
  } catch {
    saveFailed = true;
  }
}

export function reportUsage(event: UsageEvent): void {
  if (
    usageChoice() !== 'on' ||
    navigator.webdriver ||
    AUTOMATED_USER_AGENT.test(navigator.userAgent)
  )
    return;
  if (typeof fetch === 'function') {
    void fetch('/api/usage', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
      keepalive: true,
    }).catch(() => undefined);
  }
}
