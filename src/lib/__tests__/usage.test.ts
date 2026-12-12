import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestGameState } from './test-utils';
import {
  gameCompletedUsage,
  gameStartedUsage,
  parseUsageEvent,
  setUsageChoice,
  syncVisitCount,
  reportUsage,
  usageDataPoint,
} from '../usage';
import { MAX_GAME_HISTORY } from '../schemas';

describe('usage reporting', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds anonymous lifecycle events and Analytics Engine points', () => {
    const started = gameStartedUsage('classic', 'player1');
    expect(started).toEqual({
      event: 'game_started',
      mode: 'classic',
      player1: 'human',
      player2: 'classic',
      startedBy: 'player1',
    });
    expect(parseUsageEvent({ ...started, deviceId: crypto.randomUUID() })).toBeNull();
    expect(usageDataPoint(started)).toEqual({
      indexes: ['rgou'],
      blobs: ['game_started', 'classic', 'human', 'classic', 'player1', '', '', '', '3'],
      doubles: [1, 0, 0],
    });
  });

  it('validates a completed event without retaining move history', () => {
    const game = createTestGameState({
      gameStatus: 'finished',
      winner: 'player1',
      startTime: Date.now() - 500,
      history: [
        {
          player: 'player1',
          diceRoll: 1,
          pieceIndex: 0,
          fromSquare: 13,
          toSquare: 20,
          moveType: 'finish',
        },
      ],
    });
    const completed = gameCompletedUsage('watch', game, 'player2', {
      player1: 'ml',
      player2: 'oracle',
    });
    expect(completed).toMatchObject({
      event: 'game_completed',
      mode: 'watch',
      player1: 'ml',
      player2: 'oracle',
      winner: 'player1',
      startedBy: 'player2',
      moves: 1,
    });
    expect(completed).not.toHaveProperty('history');
    expect(parseUsageEvent(completed)).toEqual(completed);
  });

  it('keeps completion counters inside the analytics contract', () => {
    const game = createTestGameState({ gameStatus: 'finished', winner: 'player2', history: [] });

    expect(gameCompletedUsage('ml', game).moves).toBe(0);
    game.history = Array(MAX_GAME_HISTORY + 1).fill({
      player: 'player1',
      diceRoll: 1,
      pieceIndex: 0,
      fromSquare: -1,
      toSquare: 3,
      moveType: 'move',
    });
    expect(gameCompletedUsage('ml', game).moves).toBe(MAX_GAME_HISTORY);
  });

  it('rejects unknown events and extra fields', () => {
    expect(parseUsageEvent({ event: 'page_view' })).toBeNull();
    expect(
      parseUsageEvent({ ...gameStartedUsage('ml', 'player2'), playerId: 'secret' })
    ).toBeNull();
  });

  it('gates visits before loading and stops late reports after withdrawal', () => {
    vi.useFakeTimers();
    vi.stubGlobal('location', { hostname: 'gameofur.org' });
    const config = document.createElement('meta');
    config.name = 'visit-config';
    config.content = '{"spa":false}';
    document.head.appendChild(config);
    const visits = () => document.querySelectorAll('script[data-cf-beacon]');
    try {
      setUsageChoice(true);
      syncVisitCount();
      setUsageChoice(false);
      vi.advanceTimersByTime(9000);
      expect(visits()).toHaveLength(0);
      setUsageChoice(true);
      vi.stubGlobal('navigator', { globalPrivacyControl: true });
      syncVisitCount();
      vi.advanceTimersByTime(9000);
      expect(visits()).toHaveLength(0);
      vi.stubGlobal('navigator', { userAgent: 'Firefox' });
      syncVisitCount();
      syncVisitCount();
      vi.advanceTimersByTime(9000);
      expect(visits()).toHaveLength(1);
      setUsageChoice(false);
      syncVisitCount();
      expect(visits()).toHaveLength(0);
      const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
      expect(policy?.getAttribute('content')).toMatch(/^connect-src 'self' https:\/\/\*\.sentry\.io$/);
      policy?.remove();
    } finally {
      config.remove();
      setUsageChoice(true);
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('sends no identifiers and respects privacy settings and opt-out', () => {
    const event = gameStartedUsage('classic', 'player1');
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', fetchMock);
    try {
      vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
      reportUsage(event);
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/usage',
        expect.objectContaining({
          credentials: 'omit',
          body: JSON.stringify(event),
          keepalive: true,
        })
      );
      setUsageChoice(false);
      reportUsage(event);
      setUsageChoice(true);
      vi.stubGlobal('navigator', { globalPrivacyControl: true });
      reportUsage(event);
      vi.stubGlobal('navigator', { doNotTrack: '1' });
      reportUsage(event);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
