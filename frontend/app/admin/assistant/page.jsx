'use client';

import AICompanyAssistant from '../../../components/AICompanyAssistant';

export default function AdminAssistantPage() {
  return (
    <div className="min-h-[calc(100vh-72px)] bg-page pb-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">AI Assistant</h1>
          <p className="page-subtitle">Ask about the business, or have the assistant set up teams and tasks</p>
        </div>
      </div>
      <div className="page-body">
        <AICompanyAssistant title="Admin AI Assistant" />
      </div>
    </div>
  );
}
