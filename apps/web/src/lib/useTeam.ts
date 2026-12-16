import { useEffect, useState } from 'react';
import { useAuth, type Profile } from '../context/AuthContext';
import { supabase } from './supabase';

/** Members of the signed-in user's organization (RLS scopes the read). Demo mode returns just the demo user. */
export function useTeam() {
  const { profile, isDemo } = useAuth();
  const [members, setMembers] = useState<Profile[]>(isDemo && profile ? [profile] : []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from('team_members')
      .select('*')
      .order('full_name')
      .then(({ data }) => {
        if (!cancelled && data) setMembers(data as Profile[]);
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.organization_id]);

  return members;
}
