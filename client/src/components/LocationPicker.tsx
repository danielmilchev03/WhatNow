import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { GeoLocation } from '@whatnow/shared';
import { RADIUS_OPTIONS, formatDistance } from '../distance';

interface LocationPickerProps {
  location: GeoLocation | undefined;
  /** Only the host can change the location; everyone else sees it read-only. */
  editable: boolean;
  onChange: (location: GeoLocation) => void;
}

type Status = 'idle' | 'locating' | 'searching' | 'denied' | 'notFound' | 'failed';

/** Where to look for places: the host's own position, or a typed city, plus a radius. */
export function LocationPicker({ location, editable, onChange }: LocationPickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const radiusMeters = location?.radiusMeters ?? 1000;

  const near = location
    ? t('lobby.location.near', {
        place: location.label ?? t('lobby.location.hostLocation'),
        radius: t(...formatDistance(radiusMeters)),
      })
    : null;

  if (!editable) {
    return (
      <section>
        <h2 className="mb-2 font-semibold">{t('lobby.location.title')}</h2>
        <p className="text-gray-500 dark:text-gray-400">
          {near ?? t('lobby.location.waitingForHost')}
        </p>
      </section>
    );
  }

  const useMyLocation = () => {
    // Geolocation needs a secure origin (https or localhost), so it may be missing on a LAN URL.
    if (!navigator.geolocation) {
      setStatus('failed');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setStatus('idle');
        onChange({ lat: coords.latitude, lon: coords.longitude, radiusMeters });
      },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'failed'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setStatus('searching');
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(query.trim())}`);
      if (res.status === 404) return setStatus('notFound');
      if (!res.ok) return setStatus('failed');
      const { lat, lon, label } = (await res.json()) as { lat: number; lon: number; label: string };
      setStatus('idle');
      onChange({ lat, lon, radiusMeters, label });
    } catch {
      setStatus('failed');
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('lobby.location.title')}</h2>
      {near && <p className="text-sm">{near}</p>}

      <button
        type="button"
        onClick={useMyLocation}
        disabled={status === 'locating'}
        className="rounded-lg border-2 border-rose-600 p-2 font-semibold text-rose-600 disabled:opacity-50 dark:text-rose-400"
      >
        {status === 'locating' ? t('lobby.location.locating') : t('lobby.location.useMine')}
      </button>

      <form onSubmit={search} className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('lobby.location.cityPlaceholder')}
          aria-label={t('lobby.location.cityLabel')}
          maxLength={100}
          className="min-w-0 flex-1 rounded-lg border p-2"
        />
        <button
          type="submit"
          disabled={status === 'searching' || query.trim().length < 2}
          className="rounded-lg border p-2 disabled:opacity-50"
        >
          {t('lobby.location.search')}
        </button>
      </form>

      <label className="flex items-center gap-2 text-sm">
        {t('lobby.location.radius')}
        <select
          value={radiusMeters}
          onChange={(e) =>
            location && onChange({ ...location, radiusMeters: Number(e.target.value) })
          }
          disabled={!location}
          className="rounded-lg border p-1 dark:bg-gray-900"
        >
          {RADIUS_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {t(...formatDistance(m))}
            </option>
          ))}
        </select>
      </label>

      {status !== 'idle' && status !== 'locating' && status !== 'searching' && (
        <p role="alert" className="text-sm text-red-800 dark:text-red-200">
          {t(`lobby.location.${status}`)}
        </p>
      )}
    </section>
  );
}
