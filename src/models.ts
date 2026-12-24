import { isEmailAddress } from "@elements/app";

/** What a person can do in auth's own pages. The app's authorize hook is given one. */
export enum AuthAction {
  /** Open the users page and read every user with their roles. */
  ReadUsers,

  /** Replace the roles of a user. */
  ManageRoles,
}

/**
 * What the authorize hook is told about `AuthAction.ManageRoles`: one
 * change of a user's roles.
 */
export interface RolesChange {
  /** The id of the user whose roles change. */
  userId: string;

  /** The roles the user holds once the change is saved, as normalizeRoles returns them. */
  roles: string[];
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

/* An email address is at most this many characters. */
const MAX_EMAIL_LENGTH = 254;

/*
 * The characters that let one text name several mailboxes or carry a
 * display name. No address this package accepts holds one.
 */
const NOT_IN_AN_ADDRESS = ",;:<>()[]\"\\";

/* True for a space, a line break and any other whitespace or control character. */
function isSpaceOrControl(char: string): boolean {
  const code = char.charCodeAt(0);

  return code <= 0x20 || (code >= 0x7f && code <= 0xa0) || code === 0x1680 || (code >= 0x2000 && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202f) || code === 0x205f || code === 0x3000 || code === 0xfeff;
}

/**
 * True when the text is the address of one mailbox: at most 254
 * characters, one "@" with text before it, and after it a domain of two or
 * more names joined by dots, none of them empty. A space, a line break, a
 * control character and each of , ; : < > ( ) [ ] " \ are refused, so a
 * list of addresses and an address with a display name or a second header
 * line are not an address, and a stored address is never read as two when
 * mail is sent to it.
 *
 * The length is checked first and the text is then read once, character by
 * character, so the time it takes grows with the length and no text takes
 * long.
 */
function isBareAddress(email: string): boolean {
  if (typeof email !== "string" || email.length > MAX_EMAIL_LENGTH) {
    return false;
  }

  let at = -1;
  let dots = 0;

  for (let i = 0; i < email.length; i++) {
    const char = email[i];

    if (isSpaceOrControl(char) || NOT_IN_AN_ADDRESS.includes(char)) {
      return false;
    }

    if (char === "@") {
      if (at !== -1) {
        return false;
      }

      at = i;

      continue;
    }

    if (char === "." && at !== -1) {
      // A dot at the start or the end of the domain, or after another dot, leaves a name empty.
      if (i === at + 1 || i === email.length - 1 || email[i - 1] === ".") {
        return false;
      }

      dots++;
    }
  }

  return at > 0 && dots > 0;
}

/**
 * True when the text is an email address a user can have. `isEmailAddress`
 * of `@elements/app` decides whether a text is one address: it is the rule
 * `email()` applies to each address it sends to. That rule allows a display
 * name, as in `Ada <ada@example.test>`. A user's email is also what the
 * user is found by, so it is the address alone: `isBareAddress` refuses a
 * name, a comment and a quoted part first, and bounds the text to 254
 * characters before `isEmailAddress` reads it. It is server code, as
 * `isEmailAddress` is: a form's address is checked where it is accepted.
 *
 * @server
 */
export function isEmail(email: string): boolean {
  return isBareAddress(email) && isEmailAddress(email);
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
