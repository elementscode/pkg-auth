-- create identity
--
-- The users of an app, in their own schema. A row of identity.users is one
-- person who can sign in. How a person proves who they are (a password, a
-- code) is kept by other packages in their own tables, keyed by the user id.
--
-- Every statement can run twice without error, and names only the identity
-- schema.

create schema if not exists identity;

create or replace function identity.touchUpdatedAt()
returns trigger
language plpgsql
as $$
begin
  new.updatedAt = now();
  return new;
end;
$$;

create table if not exists identity.users (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  -- Stored lowercased, so one mailbox is one user.
  email text not null unique check (email = lower(email)),
  name text not null default '',

  -- A check names the roles it requires and the user needs every one.
  roles text[] not null default '{}',

  -- Set when the user may no longer sign in.
  disabledAt timestamptz
);

create or replace trigger usersTouchUpdatedAt
  before update on identity.users
  for each row execute function identity.touchUpdatedAt();
