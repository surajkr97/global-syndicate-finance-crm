'use client';

import AICompanyAssistant from '../../../components/AICompanyAssistant';
import { useT } from '../../../contexts/LocaleContext';

export default function SalesAssistantPage() {
  const t = useT();
  return (
    <div className="min-h-full bg-page pb-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('AI Assistant')}</h1>
          <p className="page-subtitle">{t('Ask about your leads, tasks and deals, or have the assistant create a task')}</p>
        </div>
      </div>
      <div className="page-body">
        <AICompanyAssistant title="Sales AI Assistant" />
      </div>
    </div>
  );
}
