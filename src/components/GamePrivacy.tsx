import { useEffect, useState } from 'react';
import { setUsageChoice, usageChoice } from '../lib/usage';

export default function GamePrivacy() {
  const [choice, setChoice] = useState<string>(usageChoice);
  useEffect(() => {
    const sync = () => setChoice(usageChoice());
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  return (
    <details data-testid="game-privacy" className="w-full text-center text-xs text-muted">
      <summary style={{ cursor: 'pointer' }}>Privacy</summary>
      <p>
        We count starts, finishes and results to improve the game. No player IDs or move history.
        Cloudflare stores these events for three months. Your choice stays in this browser.
      </p>
      {choice === 'blocked' || choice === 'unavailable' ? (
        <p>
          {choice === 'blocked'
            ? 'Game counts are off for this visit.'
            : 'Counts are off. Browser storage is unavailable.'}
        </p>
      ) : (
        <label>
          <input
            type="checkbox"
            checked={choice === 'on'}
            onChange={e => {
              setUsageChoice(e.currentTarget.checked);
              setChoice(usageChoice());
            }}
          />{' '}
          Share game counts
        </label>
      )}
    </details>
  );
}
