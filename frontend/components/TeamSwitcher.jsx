'use client';

import { useEffect, useState } from 'react';
import api, { getActiveTeamId, setActiveTeamId } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useT } from '../contexts/LocaleContext';

// Only reps and managers work inside a team. MD and admin always see the whole company and
// purchase works on no team, so a switcher would change nothing for them.
const TEAM_ROLES = new Set(['sales', 'manager']);

export default function TeamSwitcher({ className = '' }) {
  const t = useT();
  const { user } = useAuth();
  const role = typeof user?.role === 'string' ? user.role.toLowerCase() : '';
  const worksInTeam = TEAM_ROLES.has(role);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [value, setValue] = useState(getActiveTeamId() || '');

  useEffect(() => {
    if (!worksInTeam) return undefined;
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
  }, [worksInTeam]);

  if (!worksInTeam || loading) return null;
  if (teams.length === 0) {
    return (
      <span className={`text-[13px] text-muted ${className}`} title={t('Ask an admin to add you to a team')}>
        {t('No team')}
      </span>
    );
  }
  if (teams.length === 1) {
    return (
      <span className={`text-[13px] font-medium text-secondary truncate max-w-[10rem] px-2 ${className}`} title={t('Your team')}>
        {teams[0].name}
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
          // Reload so every team-scoped view (dashboard, tasks, leads) refetches for the new team.
          window.location.reload();
        }}
        className="input !h-8 !w-auto !text-[13px] !font-medium max-w-[10rem] truncate"
        aria-label={t('Active team')}
      >
        <option value="" disabled>
          {t('Select team')}
        </option>
        {teams.map((team) => (
          <option key={team.id} value={String(team.id)}>
            {team.name}
          </option>
        ))}
      </select>
    </div>
  );
}
