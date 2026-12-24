import { Request, Response } from "@elements/app";
import { authorize } from "../../configure";
import { AuthAction, User } from "../../models";
import { findUsersPage, listRoles } from "../../services";

/** What the users page shows. */
export interface UsersData {
  /** The page's title, for the app's <title>. */
  title: string;

  /** One page of the users the filter keeps, in name order, with their roles. */
  users: User[];

  /** The count of the users the filter keeps. */
  total: number;

  /** The page shown, from 1. */
  page: number;

  /** The most users on one page. */
  pageSize: number;

  /** How many pages there are. */
  pages: number;

  /** The text the list is searched for in names and emails, or "". */
  search: string;

  /** True when the list holds only the users with a role, false for every user. */
  withRole: boolean;

  /** The name of every role that exists, in name order, for the role editor to offer. */
  roles: string[];
}

/* One value of a query parameter that may be given more than once. */
function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/**
 * Loads the users page: the users in name order, fifty to a page. The
 * query's `page` is the page, `q` is text to find in a name or an email,
 * and `show=all` lists every user. Without `show` the page lists the users
 * who hold a role. The app's `authorize` hook decides who may see it, and
 * is given `AuthAction.ReadUsers`. It has a route's signature, so it can
 * call redirect(), throw a not-found error, or set a status, cookie or
 * header.
 */
export default function load(req: Request, res: Response): UsersData {
  authorize(AuthAction.ReadUsers);

  const query = req.query ?? {};
  const search = one(query.q).trim();
  const withRole = one(query.show) !== "all";
  const found = findUsersPage({ search, withRole, page: Number(one(query.page)) || 1 });

  return {
    title: "Users",
    ...found,
    search,
    withRole,
    roles: listRoles(),
  };
}
