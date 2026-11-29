import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Card } from '@whatnow/shared';
import { formatPicks } from '../share';

const COPIED_MS = 2000;

/** Shares "Tonight: 🎬 Inception + 🍕 Pizza 🎉" via the share sheet, or copies it. */
export function ShareResult({ picks }: { picks: Card[] }) {
  const { t } = useTranslation();
  const text = t('share.text', { picks: formatPicks(picks) });
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        // The user closed the share sheet: nothing to do.
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    try {
      // navigator.clipboard is missing on insecure origins, e.g. a phone on http://192.168.x.x.
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setFailed(false);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void share()}
        className="rounded-lg border-2 border-rose-600 p-3 font-semibold text-rose-600 dark:text-rose-400"
      >
        {copied ? t('share.copied') : t('share.button')}
      </button>
      {failed && (
        <label className="flex flex-col gap-1 text-sm text-gray-600 dark:text-gray-300">
          {t('share.copyFailed')}
          <textarea
            readOnly
            value={text}
            onFocus={(e) => e.currentTarget.select()}
            className="rounded-lg border p-2 text-gray-900 dark:text-gray-100"
          />
        </label>
      )}
    </div>
  );
}
