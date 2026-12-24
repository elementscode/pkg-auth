/** What a person can do in auth's own pages. The app's authorize hook is given one. */
export enum AuthAction {
  /** Open the users page and read every user with their roles. */
  ReadUsers,

  /** Replace the roles of a user. */
  ManageRoles,
}

/** A row of auth.users. */
export interface User {
  id: string;
  createdAt: Date;
  updatedAt: Date;

  /** Stored lowercased, and unique. */
  email: string;
  name: string;

  /**
   * The names of the roles the user holds, in name order, read from
   * auth.userRoles. A check names the roles it requires and the user
   * needs every one.
   */
  roles: string[];

  /** Set when the user may no longer sign in. */
  disabledAt: Date | null;
}

/** One page of the users list. */
export interface UsersPage {
  /** The users of this page, in the order of the function that read them. */
  users: User[];

  /** The count of every user the page is one page of. */
  total: number;

  /** The page shown, from 1. */
  page: number;

  /** The most users on one page. */
  pageSize: number;

  /** How many pages there are, at least 1. */
  pages: number;
}

/** Which users findUsersPage reads. */
export interface UsersFilter {
  /** Text a user's name or email holds, in any letter case. Empty for every user. */
  search?: string;

  /** True for only the users who hold at least one role. */
  withRole?: boolean;

  /** The page to read, from 1. */
  page?: number;
}

/**
 * A role's name as a page shows it. A role has only the name a check asks
 * for, so the label is that name with its first letter in upper case and
 * each dash or underscore as a space: "finance" is "Finance" and
 * "account-manager" is "Account manager".
 */
export function roleLabel(name: string): string {
  const words = name.replace(/[-_]+/g, " ").trim();

  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A user to create. */
export interface NewUser {
  email: string;
  name: string;

  /** Role names. One that does not exist yet is created. */
  roles?: string[];
}

/** An email address as it is stored and looked up: trimmed and lowercased. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

/**
 * Role names as they are stored: trimmed, without empty names or repeats, in
 * the order given.
 */
export function normalizeRoles(roles: string[]): string[] {
  const kept: string[] = [];

  for (const role of roles) {
    const name = role.trim();

    if (name !== "" && !kept.includes(name)) {
      kept.push(name);
    }
  }

  return kept;
}

/** True when `held` has every role in `required`. */
export function hasEveryRole(held: string[], required: string[]): boolean {
  return required.every((role) => held.includes(role));
}
