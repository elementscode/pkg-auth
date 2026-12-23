import { ForbiddenError } from "@elements/app";
import { IdentityAction, User } from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.identity`.
 */
export interface IdentityOptions {
  /** The path the app routes the pages under. Links in the pages start with it. */
  path?: string;

  /**
   * The path of the app's sign-in page. A package that proves who a person
   * is links to it, and sends a person there after sign out.
   */
  signInPath?: string;

  /**
   * Where a person is sent after signing in. Every package that finishes a
   * sign in, with a password or with a code, reads this one value.
   */
  afterSignIn?: string;
}

/**
 * Functions the app passes to identity. A name starting with `on` is an
 * event identity reports. A plain verb is a function the app supplies.
 */
export interface IdentityHooks {
  /**
   * Called after a session is started for the user, inside the same
   * `db.tx()`. A throw refuses the sign in.
   */
  onSignIn?: (user: User) => unknown;

  /** Called before the session of the user is ended, inside one `db.tx()`. */
  onSignOut?: (user: User) => unknown;

  /**
   * Decides whether the current session may take an action in identity's
   * own pages, the user list and the role editor. It is given the action
   * and allows it by returning `true`. Any other value refuses, and so does
   * a throw. With no `authorize` passed, they refuse.
   */
  authorize?: (action: IdentityAction) => boolean | Promise<boolean>;
}

const DEFAULTS: Required<IdentityOptions> = {
  path: "/account",
  signInPath: "/account/sign-in",
  afterSignIn: "/",
};

let options: Required<IdentityOptions> = DEFAULTS;

let hooks: IdentityHooks = {};

/**
 * Sets identity's options and hooks. Call it in the app's setup/packages.ts, which the web
 * server, the job worker and tests all run.
 *
 * @server
 */
export function configure(opts?: IdentityOptions, fns?: IdentityHooks): void {
  options = { ...DEFAULTS, ...opts };
  hooks = { ...fns };
}

/** @server */
export function identityOptions(): Required<IdentityOptions> {
  return options;
}

/*
 * A hook the app passes can query the database, and the build then makes it
 * async. Each hook is called through a function with a `@redirect` build tag
 * that names its async version, so the build awaits the call here and in
 * every caller, and the callers stay written as plain calls.
 */

/**
 * Throws unless the app's `authorize` hook allows the current session to
 * take the action. The hook allows by returning `true`. With no hook, or a
 * hook that returns anything else, it throws a ForbiddenError. What the
 * hook throws, such as an AuthError for a person who is not signed in, is
 * thrown as it is.
 *
 * @server
 */
export function authorize(action: IdentityAction): void {
  if (!hooks.authorize) {
    throw new ForbiddenError("@elements/identity: pass an authorize function to identity.configure() to allow access.");
  }

  if (settle(hooks.authorize(action)) !== true) {
    throw new ForbiddenError("You do not have access to this.");
  }
}

/**
 * The answer of a hook, waited for when the hook is async. The build awaits
 * this call, so the function that calls it reads the answer and not a
 * promise.
 *
 * @server
 * @redirect to=settleAsync
 */
export function settle<T>(value: T | Promise<T>): T {
  return value as T;
}

/** @server */
export async function settleAsync<T>(value: T | Promise<T>): Promise<T> {
  return await value;
}

/**
 * Calls the app's `onSignIn` hook, when one was passed.
 *
 * @server
 * @redirect to=reportSignInAsync
 */
export function reportSignIn(user: User): void {
  throw new Error("@elements/identity: reportSignIn() is called through reportSignInAsync().");
}

/** @server */
export async function reportSignInAsync(user: User): Promise<void> {
  if (hooks.onSignIn) {
    await hooks.onSignIn(user);
  }
}

/**
 * Calls the app's `onSignOut` hook, when one was passed.
 *
 * @server
 * @redirect to=reportSignOutAsync
 */
export function reportSignOut(user: User): void {
  throw new Error("@elements/identity: reportSignOut() is called through reportSignOutAsync().");
}

/** @server */
export async function reportSignOutAsync(user: User): Promise<void> {
  if (hooks.onSignOut) {
    await hooks.onSignOut(user);
  }
}
