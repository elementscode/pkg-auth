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
  /** The users of this page, oldest first. */
  users: User[];

  /** The count of every user. */
  total: number;

  /** The page shown, from 1. */
  page: number;

  /** The most users on one page. */
  pageSize: number;

  /** How many pages there are, at least 1. */
  pages: number;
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
