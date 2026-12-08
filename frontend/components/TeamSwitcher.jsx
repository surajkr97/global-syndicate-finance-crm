'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import api, { getActiveTeamId, setActiveTeamId } from '../services/api';

export default function TeamSwitcher({ className = '' }) {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [value, setValue] = useState(getActiveTeamId() || '');

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      try {
        setLoading(true);
        const res = await api.get('/teams/mine');
        if (!mounted) return;
        setTeams(res.data?.teams || []);
        const serverActive = res.data?.active_team_id;
        const current = getActiveTeamId();
        if (!current && serverActive) {
          setActiveTeamId(serverActive);
          setValue(String(serverActive));
        }
      } catch {
        // ignore (e.g. not logged in)
      } finally {
        if (mounted) setLoading(false);
      }
    };
    run();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return null;
  if (teams.length === 0) {
    return (
      <span className={`text-[13px] text-muted ${className}`} title="Ask an admin to add you to a team">
        No team
      </span>
    );
  }

  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          setActiveTeamId(v);
          // Trigger global refresh to update all scoped components (dashboard, tasks, leads)
          window.location.reload();
        }}

        className="input !h-10 !w-auto appearance-none !pr-9 !text-[14px] !font-medium max-w-[12rem] truncate cursor-pointer"
        aria-label="Active team"
      >
        <option value="" disabled>
          Select team
        </option>
        {teams.map((t) => (
          <option key={t.id} value={String(t.id)}>
            {t.name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
    </div>
  );
}

