import { NotFoundError, ValidationError, db } from "@elements/app";
import { authorize } from "./configure";
import { AuthAction, RolesChange, User, normalizeRoles } from "./models";
import { requireUser, setRoles } from "./services";

/* What saveRoles answers when the change would take away the caller's own right to make it. */
const KEEPS_ACCESS = "This change would leave you unable to manage roles, so it was not saved.";

/* A user's id as Postgres returns it: a UUID in lowercase with its four dashes. */
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/*
 * The change saveRoles was sent, checked once: the hook is asked about
 * these values and these values are written. An id that is not text in the
 * form Postgres returns names no user, so it is refused here and never
 * converted: Postgres would read an id in capitals, or a list holding one
 * id, as that user's id. Roles that are not a list of names are refused.
 */
function checkedChange(userId: string, roles: string[]): RolesChange {
  if (typeof userId !== "string" || !USER_ID.test(userId)) {
    throw new NotFoundError("No user has this id.");
  }

  if (!Array.isArray(roles) || roles.some((role) => typeof role !== "string")) {
    throw new ValidationError();
  }

  return { userId, roles: normalizeRoles(roles) };
}

/**
 * Replaces the roles of a user, from the users page. The app's `authorize`
 * hook decides who may, and is given `AuthAction.ManageRoles` with the
 * user's id and the new roles.
 *
 * The hook is asked again once the roles are written, in the same
 * transaction. When it no longer allows the caller, the caller has removed
 * the role that lets them manage roles, the write is undone and a
 * ValidationError says so. The caller can change anyone else freely and
 * still holds the right afterwards, so the last person who can manage
 * roles can never be removed.
 *
 * One call writes at a time. Each takes a Postgres advisory lock for its
 * transaction and asks the hook again once it holds the lock, so a caller
 * whose own role another call removed while this one waited is refused. Of
 * two people who remove each other at the same moment, one is saved and
 * the other is refused.
 *
 * @rpc
 */
export function saveRoles(userId: string, roles: string[]): User {
  requireUser();

  const about = checkedChange(userId, roles);

  authorize(AuthAction.ManageRoles, about);

  return db.tx(() => {
    db.query`select pg_advisory_xact_lock(hashtext('auth.saveRoles'))`;

    authorize(AuthAction.ManageRoles, about);

    const saved = setRoles(about.userId, about.roles);

    try {
      authorize(AuthAction.ManageRoles, about);
    } catch {
      throw new ValidationError(KEEPS_ACCESS);
    }

    return saved;
  });
}
