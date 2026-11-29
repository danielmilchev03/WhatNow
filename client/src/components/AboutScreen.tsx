import { useTranslation } from 'react-i18next';

/** What the app is, and the attribution every data source requires. */
export function AboutScreen({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{t('about.title')}</h2>
      <p>{t('about.intro')}</p>

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">{t('about.sourcesTitle')}</h3>
        <p className="text-sm">{t('about.local')}</p>
        <div className="flex flex-col gap-2 rounded-xl border p-4 text-sm">
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noreferrer"
            className="flex flex-col gap-2 font-semibold text-[#01b4e4]"
          >
            {/* TMDB's official logo, unmodified, from themoviedb.org/about/logos-attribution. */}
            <img src="/tmdb-logo.svg" alt="" className="h-4 w-auto self-start" />
            {t('about.tmdbName')}
          </a>
          <p>{t('about.tmdbNotice')}</p>
          <p>
            {t('about.justWatch')}{' '}
            <a
              href="https://www.justwatch.com/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              JustWatch
            </a>
          </p>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border p-4 text-sm">
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline"
          >
            {t('attribution.osm')}
          </a>
          <p>{t('about.osm')}</p>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border p-4 text-sm">
          <a
            href="https://foursquare.com/"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline"
          >
            {t('attribution.foursquare')}
          </a>
          <p>{t('about.foursquare')}</p>
        </div>
      </section>

      <button type="button" onClick={onClose} className="rounded-lg border p-3">
        {t('about.close')}
      </button>
    </div>
  );
}
