import { authorize } from "./configure";
import { IdentityAction, User } from "./models";
import { setRoles } from "./services";

/**
 * Replaces the roles of a user, from the users page. The app's `authorize`
 * hook decides who may, and is given `IdentityAction.ManageRoles`.
 *
 * @rpc
 */
export function saveRoles(userId: string, roles: string[]): User {
  authorize(IdentityAction.ManageRoles);

  return setRoles(userId, roles);
}
