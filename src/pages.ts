import { Request } from "@elements/app";
import { authorize } from "./configure";
import { UsersViewData } from "./models";
import { listUsers } from "./services";

/**
 * The data of the users page, the attributes of UsersView. The app's
 * `authorize` hook decides who may see it.
 *
 * @server
 */
export function usersPage(req: Request): UsersViewData {
  authorize();

  return {
    users: listUsers(),
  };
}
