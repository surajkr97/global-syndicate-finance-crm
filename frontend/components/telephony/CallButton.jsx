'use client';

import { useEffect, useState } from 'react';
import { Phone, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useT } from '../../contexts/LocaleContext';
import { useNotification } from '../../contexts/NotificationContext';

// Phone-first call: the CRM rings the user's own mobile, then connects the customer
// from the company number. Twilio is used while connected, otherwise Exotel.
export default function CallButton({ leadId, clientId, dealId, phone, onPlaced }) {
  const t = useT();
  const { showToast } = useNotification();
  const [connection, setConnection] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get('/telephony/connection')
      .then((res) => { if (!cancelled) setConnection(res.data || null); })
      .catch(() => { if (!cancelled) setConnection(null); });
    return () => { cancelled = true; };
  }, []);

  if (!phone || !connection?.provider) return null;

  const call = async () => {
    if (!connection.has_agent_phone) {
      showToast(t('Add your mobile number to your profile first. Calls ring that phone.'), 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/telephony/click-to-call', {
        lead_id: leadId || undefined,
        client_id: clientId || undefined,
        deal_id: dealId || undefined,
      });
      showToast(t('Your phone will ring now. Answer it and we connect the customer.'), 'success');
      if (onPlaced) onPlaced(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail;
      showToast(typeof detail === 'string' ? t(detail) : t('Could not place the call. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={call} disabled={busy} className="btn btn-secondary disabled:opacity-50">
      {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Phone size={14} aria-hidden="true" />}
      {busy ? t('Calling…') : t('Call')}
    </button>
  );
}
