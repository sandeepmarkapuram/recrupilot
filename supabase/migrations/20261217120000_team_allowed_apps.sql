-- Per-application access control for employees (PulsePilot / RecruPilot).
alter table team_members add column if not exists allowed_apps text[] not null default '{pulsepilot}';

-- Existing employees already use RecruPilot: keep their access.
update team_members set allowed_apps = '{pulsepilot,recrupilot}';
