'use client';

import { usePathname } from 'next/navigation';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { useSoftphone } from '../../contexts/SoftphoneContext';
import { useT } from '../../contexts/LocaleContext';

const CUSTOMER_PAGES = ['/f', '/w', '/p', '/c', '/book'];

const CARD = 'fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 w-[min(420px,92vw)] bg-ink text-white rounded-xl shadow-pop p-4';

export default function SoftphoneBar() {
  const t = useT();
  const pathname = usePathname();
  const {
    enabled,
    status,
    error,
    remoteLabel,
    muted,
    elapsedLabel,
    hangup,
    acceptIncoming,
    rejectIncoming,
    toggleMute,
  } = useSoftphone();

  if (!enabled) return null;

  if (status === 'incoming') {
    return (
      <div className={CARD} role="alertdialog" aria-label={t('Incoming call')}>
        <p className="flex items-center gap-2 text-[13px] font-medium !text-white/75">
          <Phone size={14} aria-hidden="true" />
          {t('Incoming call')}
        </p>
        <p className="mt-2 text-[18px] font-semibold leading-tight truncate !text-white tabular-nums">{remoteLabel}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={rejectIncoming} className="h-9 px-3.5 rounded-md text-[14px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors">
            {t('Decline')}
          </button>
          <button type="button" onClick={acceptIncoming} className="inline-flex h-9 items-center gap-1.5 px-4 rounded-md bg-white text-ink hover:bg-white/90 text-[14px] font-semibold transition-colors">
            <Phone size={14} aria-hidden="true" /> {t('Answer')}
          </button>
        </div>
      </div>
    );
  }

  if (status === 'idle') {
    if (!error || CUSTOMER_PAGES.some((p) => pathname === p || pathname?.startsWith(`${p}/`))) return null;
    return (
      <div className="fixed bottom-6 left-6 z-[70] max-w-sm rounded-lg border border-border bg-surface text-[13px] text-primary px-3 py-2 shadow-pop" role="status">
        {t('Browser phone')}: {t(error)}
      </div>
    );
  }

  const label = status === 'connecting' ? t('Connecting…') : status === 'ringing' ? t('Ringing…') : t('On call');

  return (
    <div className={`${CARD} flex items-center gap-3`} role="status">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold truncate !text-white tabular-nums">{remoteLabel || label}</p>
        <p className="text-[13px] !text-white/70">{label}{status === 'open' ? ` · ${elapsedLabel}` : ''}</p>
      </div>
      {status === 'open' && (
        <button
          type="button"
          onClick={toggleMute}
          className="h-9 w-9 inline-flex items-center justify-center rounded-md text-white/80 hover:bg-white/10 hover:text-white transition-colors"
          aria-label={muted ? t('Unmute') : t('Mute')}
        >
          {muted ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
      )}
      <button type="button" onClick={hangup} className="inline-flex h-9 items-center gap-1.5 px-3.5 rounded-md bg-error text-white hover:opacity-90 text-[14px] font-semibold transition-opacity">
        <PhoneOff size={14} aria-hidden="true" /> {t('End')}
      </button>
    </div>
  );
}
