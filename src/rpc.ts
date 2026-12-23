import { authorize } from "./configure";
import { AuthAction, User } from "./models";
import { setRoles } from "./services";

/**
 * Replaces the roles of a user, from the users page. The app's `authorize`
 * hook decides who may, and is given `AuthAction.ManageRoles`.
 *
 * @rpc
 */
export function saveRoles(userId: string, roles: string[]): User {
  authorize(AuthAction.ManageRoles);

  return setRoles(userId, roles);
}
