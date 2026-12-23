'use client';

import { useT } from '../../contexts/LocaleContext';

export default function PurchaseLayout() {
    const t = useT();
    return (
        <div className="p-8">
            <div className="panel px-6 py-10 text-center text-[14px] text-muted">
                {t('The Purchase role is turned off. Ask your admin to change your role.')}
            </div>
        </div>
    );
}
