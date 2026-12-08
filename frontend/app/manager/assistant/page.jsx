'use client';

import AICompanyAssistant from '../../../components/AICompanyAssistant';
import { useT } from '../../../contexts/LocaleContext';

export default function ManagerAssistantPage() {
  const t = useT();
  return (
    <div className="min-h-full bg-page pb-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('AI Assistant')}</h1>
          <p className="page-subtitle">{t('Ask about your team, pipeline and money owed')}</p>
        </div>
      </div>
      <div className="page-body">
        <AICompanyAssistant title="Manager AI Assistant" />
      </div>
    </div>
  );
}
