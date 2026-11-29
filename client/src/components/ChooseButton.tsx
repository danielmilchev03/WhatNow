import { useTranslation } from 'react-i18next';

/** Combo night: the host keeps this card and moves on to the next deck. */
export function ChooseButton({ onChoose }: { onChoose: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onChoose}
      className="shrink-0 rounded-lg bg-rose-600 px-2 py-1 text-sm font-semibold text-white"
    >
      {t('combo.choose')}
    </button>
  );
}
