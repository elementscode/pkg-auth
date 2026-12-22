/// <reference path="./types/session.d.ts" />
import { AuthError, ForbiddenError, ValidationError, db, session } from "@elements/app";
import { reportSignIn, reportSignOut } from "./configure";
import { NewUser, User, hasEveryRole, isEmail, normalizeEmail, normalizeRoles } from "./models";

/**
 * Adds a user. The email is stored lowercased, and an email that is already
 * a user is refused.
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

    return db.query<User>`
      insert into identity.users (
        email,
        name,
        roles
      ) values (
        ${email},
        ${user.name.trim()},
        ${normalizeRoles(user.roles ?? [])}::text[]
      )
      returning
        id,
        createdAt,
        updatedAt,
        email,
        name,
        roles,
        disabledAt
    `.firstOrThrow();
  });
}

/** @server */
export function findUser(id: string): User | undefined {
  return db.query<User>`
    select
      id,
      createdAt,
      updatedAt,
      email,
      name,
      roles,
      disabledAt
    from identity.users
    where id = ${id}
  `.first() ?? undefined;
}

/** @server */
export function findUserByEmail(email: string): User | undefined {
  return db.query<User>`
    select
      id,
      createdAt,
      updatedAt,
      email,
      name,
      roles,
      disabledAt
    from identity.users
    where email = ${normalizeEmail(email)}
  `.first() ?? undefined;
}

/**
 * Every user, oldest first.
 *
 * @server
 */
export function listUsers(): User[] {
  return db.query<User>`
    select
      id,
      createdAt,
      updatedAt,
      email,
      name,
      roles,
      disabledAt
    from identity.users
    order by createdAt, id
  `.all();
}

/**
 * Replaces the roles of a user and returns the user. A session holds the
 * roles the user had at sign in, so the user's sessions on other devices are
 * ended, and they sign in again with the new roles. When the user is the one
 * signed in to the current session, that session takes the new roles.
 *
 * @server
 */
export function setRoles(userId: string, roles: string[]): User {
  return db.tx(() => {
    const user = db.query<User>`
      update identity.users
      set roles = ${normalizeRoles(roles)}::text[]
      where id = ${userId}
      returning
        id,
        createdAt,
        updatedAt,
        email,
        name,
        roles,
        disabledAt
    `.firstOrThrow("No user has this id.");

    const currentId = session.id();
    const current = session.get("userId") === user.id;

    for (const row of session.findActiveSessions("userId", user.id)) {
      if (row.id !== currentId) {
        session.revoke(row.token);
      }
    }

    if (current) {
      session.login({ userId: user.id, roles: user.roles });
    }

    return user;
  });
}

/**
 * The user signed in to the current session. Undefined when nobody is signed
 * in, and when the user was removed or disabled after signing in.
 *
 * @server
 */
export function currentUser(): User | undefined {
  const userId = session.get("userId");

  if (!userId) {
    return undefined;
  }

  const user = findUser(userId);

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
    throw new AuthError("Sign in to continue.");
  }

  return user;
}

/**
 * The signed-in user, who must have every role named. Throws an AuthError,
 * status 401, when nobody is signed in, and a ForbiddenError, status 403,
 * when the user lacks one of the roles. The roles are read from the session,
 * and from the user's row when the session has none.
 *
 * @server
 */
export function requireRoles(roles: string[]): User {
  const user = requireUser();
  const held = session.get("roles") ?? user.roles;

  if (!hasEveryRole(held, roles)) {
    throw new ForbiddenError("You do not have access to this.");
  }

  return user;
}

/**
 * Starts a session for a user, then calls the `onSignIn` hook. Other
 * packages call this once the person has proved who they are. A disabled
 * user is refused.
 *
 * @server
 */
export function signIn(userId: string): User {
  const user = findUser(userId);

  if (!user || user.disabledAt) {
    throw new AuthError("This account cannot sign in.");
  }

  return db.tx(() => {
    session.login({ userId: user.id, roles: user.roles });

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
