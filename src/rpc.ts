import { redirect } from "@elements/app";
import { authorize, identityOptions } from "./configure";
import { IdentityAction, User } from "./models";
import { setRoles, signOut } from "./services";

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

/**
 * Ends the current session and sends the browser to the sign-in path. It
 * acts only on the caller's own session, so it needs no `authorize`.
 *
 * @rpc
 */
export function signOutNow(): void {
  signOut();
  redirect(identityOptions().signInPath);
}
