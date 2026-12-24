import { AuthError, ForbiddenError, NotFoundError, ValidationError, db, session, sql } from "@elements/app";
import { checkSignInGuards, reportSignIn, reportSignOut } from "./configure";
import { NewUser, User, UsersFilter, UsersPage, hasEveryRole, isEmail, normalizeEmail, normalizeRoles } from "./models";

/*
 * Makes the roles of a user exactly the names given. A name that is not a
 * row of auth.roles yet becomes one. Called inside a transaction.
 */
function writeRoles(userId: string, names: string[]): void {
  // The names are written in name order whatever order they were given in.
  // Each new name is held until the transaction ends, so two calls that
  // wrote the same new names in opposite orders would each wait for the
  // other, and Postgres would stop one with "deadlock detected".
  db.query`
    insert into auth.roles (
      name
    )
    select given.name
    from unnest(${names}::text[]) as given (name)
    order by given.name
    on conflict (name) do nothing
  `;

  db.query`
    delete from auth.userRoles ur
    using auth.roles r
    where r.id = ur.roleId
      and ur.userId = ${userId}
      and r.name <> all(${names}::text[])
  `;

  db.query`
    insert into auth.userRoles (
      userId,
      roleId
    )
    select
      ${userId}::uuid,
      r.id
    from auth.roles r
    where r.name = any(${names}::text[])
    on conflict (userId, roleId) do nothing
  `;
}

/**
 * Adds a user. The email is stored lowercased, and an email that is already
 * a user is refused. A role that does not exist yet is created.
 *
 * @server
 */
export function createUser(user: NewUser): User {
  const email = normalizeEmail(user.email);

  if (!isEmail(email)) {
    throw new ValidationError({ email: ["Enter a valid email address."] });
  }

  return db.tx(() => {
    if (findUserByEmail(email)) {
      throw new ValidationError({ email: ["A user with this email already exists."] });
    }

    const created = db.query<{ id: string }>`
      insert into auth.users (
        email,
        name
      ) values (
        ${email},
        ${user.name.trim()}
      )
      returning id
    `.firstOrThrow();

    writeRoles(created.id, normalizeRoles(user.roles ?? []));

    return findUserOrThrow(created.id);
  });
}

/*
 * The columns of a user, read from auth.users as `u`, with the names of
 * the roles they hold, in name order, joined from auth.userRoles and
 * auth.roles.
 */
const USER = sql`
  u.id,
  u.createdAt,
  u.updatedAt,
  u.email,
  u.name,
  coalesce((
    select array_agg(r.name order by r.name)
    from auth.userRoles ur
    join auth.roles r on r.id = ur.roleId
    where ur.userId = u.id
  ), '{}'::text[]) as roles,
  u.disabledAt
`;

/* How many users one page of the users list holds. */
const USERS_PAGE_SIZE = 50;

/** @server */
export function findUser(id: string): User | undefined {
  return db.query<User>`
    select ${USER}
    from auth.users u
    where u.id = ${id}
  `.first() ?? undefined;
}

function findUserOrThrow(id: string): User {
  const user = findUser(id);

  if (!user) {
    throw new NotFoundError("No user has this id.");
  }

  return user;
}

/** @server */
export function findUserByEmail(email: string): User | undefined {
  return db.query<User>`
    select ${USER}
    from auth.users u
    where u.email = ${normalizeEmail(email)}
  `.first() ?? undefined;
}

/**
 * Every user, oldest first.
 *
 * @server
 */
export function listUsers(): User[] {
  return db.query<User>`
    select ${USER}
    from auth.users u
    order by u.createdAt, u.id
  `.all();
}

/**
 * One page of the users, oldest first, fifty to a page, with the count of
 * every user. A page past the last one is the last one.
 *
 * @server
 */
export function listUsersPage(page: number = 1): UsersPage {
  const total = db.query<{ count: number }>`
    select count(*)::int as count
    from auth.users
  `.firstOrThrow("count returned no row").count;

  const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const shown = Math.min(Math.max(1, Math.floor(page) || 1), pages);

  const users = db.query<User>`
    select ${USER}
    from auth.users u
    order by u.createdAt, u.id
    limit ${USERS_PAGE_SIZE}
    offset ${(shown - 1) * USERS_PAGE_SIZE}
  `.all();

  return { users, total, page: shown, pageSize: USERS_PAGE_SIZE, pages };
}

/**
 * One page of the users in name order, fifty to a page, with the count of
 * the users the filter keeps. `search` keeps the users whose name or email
 * holds the text, and `withRole` keeps the users who hold a role. A page
 * past the last one is the last one.
 *
 * @server
 */
export function findUsersPage(filter: UsersFilter = {}): UsersPage {
  const text = (filter.search ?? "").trim();
  const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const withRole = filter.withRole === true;

  const total = db.query<{ count: number }>`
    select count(*)::int as count
    from auth.users u
    where (
        ${text}::text = ''
        or u.name ilike ${pattern}
        or u.email ilike ${pattern}
      )
      and (
        not ${withRole}::boolean
        or exists (
          select 1
          from auth.userRoles ur
          where ur.userId = u.id
        )
      )
  `.firstOrThrow("count returned no row").count;

  const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const shown = Math.min(Math.max(1, Math.floor(filter.page ?? 1) || 1), pages);

  const users = db.query<User>`
    select ${USER}
    from auth.users u
    where (
        ${text}::text = ''
        or u.name ilike ${pattern}
        or u.email ilike ${pattern}
      )
      and (
        not ${withRole}::boolean
        or exists (
          select 1
          from auth.userRoles ur
          where ur.userId = u.id
        )
      )
    order by
      lower(u.name),
      u.email,
      u.id
    limit ${USERS_PAGE_SIZE}
    offset ${(shown - 1) * USERS_PAGE_SIZE}
  `.all();

  return { users, total, page: shown, pageSize: USERS_PAGE_SIZE, pages };
}

/**
 * True when at least one user exists. It reads one row, so a sign-up page
 * calls it on each load to find out whether the first user is still to be
 * created.
 *
 * @server
 */
export function hasUsers(): boolean {
  return !db.query`
    select 1
    from auth.users
    limit 1
  `.empty();
}

/**
 * The name of every role, in name order. A role exists once createUser or
 * setRoles has been given its name.
 *
 * @server
 */
export function listRoles(): string[] {
  return db.query<{ name: string }>`
    select name
    from auth.roles
    order by name
  `.all().map((role) => role.name);
}

/**
 * Replaces the roles of a user and returns the user. A role that does not
 * exist yet is created. The session holds only the user's id, and the roles
 * are read from the database on every call, so the new roles apply on the
 * user's next request on every device.
 *
 * @server
 */
export function setRoles(userId: string, roles: string[]): User {
  return db.tx(() => {
    // The lock makes two calls for one user run one after the other.
    const found = !db.query`
      select 1
      from auth.users
      where id = ${userId}
      for update
    `.empty();

    if (!found) {
      throw new NotFoundError("No user has this id.");
    }

    writeRoles(userId, normalizeRoles(roles));

    return findUserOrThrow(userId);
  });
}

/**
 * The user signed in to the current session. Undefined when nobody is signed
 * in, and when the user was removed or disabled after signing in.
 *
 * @server
 */
export function currentUser(): User | undefined {
  if (!session.isLoggedIn()) {
    return undefined;
  }

  const user = findUser(session.userId());

  if (!user || user.disabledAt) {
    return undefined;
  }

  return user;
}

/**
 * The user signed in to the current session. Throws an AuthError, status
 * 401, when there is none.
 *
 * @server
 */
export function requireUser(): User {
  const user = currentUser();

  if (!user) {
    throw new AuthError();
  }

  return user;
}

/**
 * The signed-in user, who must have every role named. Throws an AuthError,
 * status 401, when nobody is signed in, and a ForbiddenError, status 403,
 * when the user lacks one of the roles. The roles are read from the
 * database on every call, so a role that was removed is refused on the next
 * request.
 *
 * @server
 */
export function requireRoles(roles: string[]): User {
  const user = requireUser();

  if (!hasEveryRole(user.roles, roles)) {
    throw new ForbiddenError();
  }

  return user;
}

/**
 * Starts a session for a user, then calls the `onSignIn` hook. Other
 * packages call this once the person has proved who they are. A disabled
 * user is refused. So is a user a guard added with guardSignIn does not
 * allow, with a bare AuthError: the guards are asked inside the transaction,
 * before the session starts.
 *
 * @server
 */
export function signIn(userId: string): User {
  const user = findUser(userId);

  if (!user || user.disabledAt) {
    throw new AuthError("This account cannot sign in.");
  }

  return db.tx(() => {
    checkSignInGuards(user);

    session.login(user.id);

    reportSignIn(user);

    return user;
  });
}

/**
 * Calls the `onSignOut` hook with the signed-in user, then ends the current
 * session. Does nothing when nobody is signed in.
 *
 * @server
 */
export function signOut(): void {
  const user = currentUser();

  db.tx(() => {
    if (user) {
      reportSignOut(user);
    }

    session.logout();
  });
}
