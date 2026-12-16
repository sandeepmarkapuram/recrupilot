-- Employee profile fields shown in the Team Directory and editable on My Profile.
alter table team_members
  add column if not exists designation text,
  add column if not exists phone text,
  add column if not exists location text,
  add column if not exists bio text;
