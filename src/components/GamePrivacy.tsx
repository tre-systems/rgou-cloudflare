import { useEffect, useState } from 'react';
import { setUsageChoice, syncVisitCount, usageChoice } from '../lib/usage';

export default function GamePrivacy() {
  const [choice, setChoice] = useState<string>(usageChoice);
  useEffect(() => {
    const sync = () => {
      setChoice(usageChoice());
      syncVisitCount();
    };
    sync();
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
        To improve the game, Cloudflare measures visits and load times. We count starts,
        finishes and results without player IDs or move history.
        Cloudflare stores game counts for three months. Your choice stays in this browser.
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
              syncVisitCount();
              setChoice(usageChoice());
            }}
          />{' '}
          Share visit and game counts
        </label>
      )}
    </details>
  );
}
