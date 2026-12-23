-- create auth
--
-- The users of an app and their roles, in their own schema. A row of
-- auth.users is one person who can sign in. A row of auth.roles is
-- one role the app checks for, and a row of auth.userRoles says a user
-- holds a role. How a person proves who they are (a password, a code) is
-- kept by other packages in their own tables, keyed by the user id.
--
-- Every statement can run twice without error, and names only the auth
-- schema.

create schema if not exists auth;

create or replace function auth.touchUpdatedAt()
returns trigger
language plpgsql
as $$
begin
  new.updatedAt = now();
  return new;
end;
$$;

-- The lock rule, defined once for every package that counts wrong answers
-- (a wrong password, a wrong code). It is given the count, the time of the
-- last failure and the lock as stored, and returns what to store after one
-- more failure. A lock that has not ended is returned as it is, with the
-- count as it is, so no failure shortens or removes a lock. A count older
-- than lockMinutes starts again at one. The failure that reaches
-- maxFailures locks for lockMinutes and starts the count again at zero.
--
-- The caller reads the three stored values and writes both results in one
-- update statement, or while it holds a lock on the row, and sets its
-- lastFailedAt to now(). Two failures counted from one stored count would
-- otherwise be counted as one.
create or replace function auth.countFailure(
  failedCount integer,
  lastFailedAt timestamptz,
  lockedUntil timestamptz,
  maxFailures integer,
  lockMinutes integer,
  out nextFailedCount integer,
  out nextLockedUntil timestamptz
)
language plpgsql
stable
as $$
begin
  if lockedUntil > now() then
    nextFailedCount := failedCount;
    nextLockedUntil := lockedUntil;
  elsif lastFailedAt < now() - lockMinutes * interval '1 minute' then
    nextFailedCount := 1;
    nextLockedUntil := null;
  elsif failedCount + 1 >= maxFailures then
    nextFailedCount := 0;
    nextLockedUntil := now() + lockMinutes * interval '1 minute';
  else
    nextFailedCount := failedCount + 1;
    nextLockedUntil := null;
  end if;
end;
$$;

create table if not exists auth.users (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  -- Stored trimmed and lowercased, so one mailbox is one user.
  email text not null unique check (email = lower(btrim(email)) and email <> ''),

  -- What the person is called. It may be empty, and then the email is shown.
  name text not null,

  -- Set when the user may no longer sign in.
  disabledAt timestamptz
);

-- The user list is read oldest first.
create index if not exists usersCreatedAt on auth.users (createdAt, id);

create or replace trigger usersTouchUpdatedAt
  before update on auth.users
  for each row execute function auth.touchUpdatedAt();

create table if not exists auth.roles (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  -- The name a check asks for, such as 'finance'. The app names its roles.
  name text not null unique check (name = btrim(name) and name <> '')
);

create or replace trigger rolesTouchUpdatedAt
  before update on auth.roles
  for each row execute function auth.touchUpdatedAt();

-- One row for each role a user holds. A check names the roles it requires
-- and the user needs every one.
create table if not exists auth.userRoles (
  -- The row is part of the user, and goes when the user does.
  userId uuid not null references auth.users (id) on delete cascade,

  -- A role that a user still holds cannot be deleted.
  roleId uuid not null references auth.roles (id) on delete restrict,
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  primary key (userId, roleId)
);

-- The primary key starts with userId. This one finds every user of a role.
create index if not exists userRolesRoleId on auth.userRoles (roleId);

create or replace trigger userRolesTouchUpdatedAt
  before update on auth.userRoles
  for each row execute function auth.touchUpdatedAt();
