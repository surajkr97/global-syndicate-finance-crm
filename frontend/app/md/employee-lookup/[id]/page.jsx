'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import api from '@/services/api';
import { useT } from '../../../../contexts/LocaleContext';
import EmployeeProfile from '../../../../components/insights/EmployeeProfile';
import PageHead, { PageMessage, LoadingBlock } from '../../../../components/insights/PageHead';

export default function EmployeeDetailPage() {
    const t = useT();
    const { id } = useParams();
    const router = useRouter();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const fetchEmployee = async () => {
        try {
            setLoading(true);
            setError('');
            const res = await api.get(`/md/employee-lookup/${id}`);
            setData(res.data);
        } catch (err) {
            setError(err?.response?.status === 404 ? 'notfound' : 'failed');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { if (id) fetchEmployee(); }, [id]);

    const back = (
        <button onClick={() => router.back()} className="-ml-1 mb-2 inline-flex items-center gap-1.5 rounded px-1 text-[13px] text-muted hover:text-primary">
            <ArrowLeft size={14} aria-hidden="true" /> {t('Back')}
        </button>
    );

    return (
        <div className="min-h-[calc(100vh-56px)] bg-page pb-8">
            <div className="page-header">
                <div>
                    {back}
                    <h1 className="page-title">{t('Employee')}</h1>
                </div>
            </div>
            {loading ? <LoadingBlock rows={4} /> : error || !data?.employee ? (
                <PageMessage
                    title={error === 'failed' ? t('Employee could not be loaded') : t('Employee not found')}
                    body={error === 'failed' ? t('Check your connection and try again.') : t('The number may be wrong, or the person is not in your company.')}
                    action={error === 'failed' ? t('Try again') : undefined}
                    onAction={fetchEmployee}
                />
            ) : (
                <div className="page-body"><EmployeeProfile data={data} /></div>
            )}
        </div>
    );
}
