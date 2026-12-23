import { Request, Response } from "@elements/app";
import { authorize } from "../../configure";
import { IdentityAction, User } from "../../models";
import { listRoles, listUsers } from "../../services";

/** What the users page shows. */
export interface UsersData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** Every user, with their roles. */
  users: User[];

  /** The name of every role that exists, in name order, for the role editor to offer. */
  roles: string[];
}

/**
 * Loads the users page. The app's `authorize` hook decides who may see it,
 * and is given `IdentityAction.ReadUsers`. It has a route's signature, so it
 * can call redirect(), throw a not-found error, or set a status, cookie or
 * header.
 */
export default function load(req: Request, res: Response): UsersData {
  authorize(IdentityAction.ReadUsers);

  return {
    title: "Users",
    users: listUsers(),
    roles: listRoles(),
  };
}
