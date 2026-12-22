import { Request } from "@elements/app";
import { authorize } from "./configure";
import { IdentityAction, UsersViewData } from "./models";
import { listUsers } from "./services";

/**
 * The data of the users page, the attributes of UsersView. The app's
 * `authorize` hook decides who may see it, and is given
 * `IdentityAction.ReadUsers`.
 *
 * @server
 */
export function usersPage(req: Request): UsersViewData {
  authorize(IdentityAction.ReadUsers);

  return {
    users: listUsers(),
  };
}
