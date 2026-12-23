import { Request, Response } from "@elements/app";
import { authorize, authOptions } from "../../configure";
import { AuthAction, User } from "../../models";
import { listRoles, listUsersPage } from "../../services";

/** What the users page shows. */
export interface UsersData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** The path the app routes the package's pages under. Links start with it. */
  path: string;

  /** One page of the users, oldest first, with their roles. */
  users: User[];

  /** The count of every user. */
  total: number;

  /** The page shown, from 1. */
  page: number;

  /** The most users on one page. */
  pageSize: number;

  /** How many pages there are. */
  pages: number;

  /** The name of every role that exists, in name order, for the role editor to offer. */
  roles: string[];
}

/* One value of a query parameter that may be given more than once. */
function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/**
 * Loads the users page: the users oldest first, fifty to a page. The
 * query's `page` is the page. The app's `authorize` hook decides who may see
 * it, and is given `AuthAction.ReadUsers`. It has a route's signature,
 * so it can call redirect(), throw a not-found error, or set a status,
 * cookie or header.
 */
export default function load(req: Request, res: Response): UsersData {
  authorize(AuthAction.ReadUsers);

  const query = req.query ?? {};
  const found = listUsersPage(Number(one(query.page)) || 1);

  return {
    title: "Users",
    path: authOptions().path,
    ...found,
    roles: listRoles(),
  };
}
