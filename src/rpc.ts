import { ValidationError, db } from "@elements/app";
import { authorize } from "./configure";
import { AuthAction, User } from "./models";
import { setRoles } from "./services";

/* What saveRoles answers when the change would take away the caller's own right to make it. */
const KEEPS_ACCESS = "This change would leave you unable to manage roles, so it was not saved.";

/**
 * Replaces the roles of a user, from the users page. The app's `authorize`
 * hook decides who may, and is given `AuthAction.ManageRoles`.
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
  authorize(AuthAction.ManageRoles);

  return db.tx(() => {
    db.query`select pg_advisory_xact_lock(hashtext('auth.saveRoles'))`;

    authorize(AuthAction.ManageRoles);

    const saved = setRoles(userId, roles);

    try {
      authorize(AuthAction.ManageRoles);
    } catch {
      throw new ValidationError(KEEPS_ACCESS);
    }

    return saved;
  });
}
