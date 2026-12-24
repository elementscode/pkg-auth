import { AuthError, ForbiddenError } from "@elements/app";
import { AuthAction, RolesChange, User } from "./models";
import { currentUser } from "./services";

/**
 * Functions the app passes to auth. A name starting with `on` is an
 * event auth reports. A plain verb is a function the app supplies.
 */
export interface AuthHooks {
  /**
   * Called after a session is started for the user, inside the same
   * `db.tx()`. A throw refuses the sign in.
   */
  onSignIn?: (user: User) => unknown;

  /** Called before the session of the user is ended, inside one `db.tx()`. */
  onSignOut?: (user: User) => unknown;

  /**
   * Decides whether the current session may take an action in auth's
   * own pages, the user list and the role editor. It is given the action
   * and allows it by returning `true`. Any other value refuses, and so does
   * a throw. With no `authorize` passed, they refuse. For
   * `AuthAction.ManageRoles` it is also given `about`: the user whose roles
   * change and the roles the change gives them.
   */
  authorize?: (action: AuthAction, about?: RolesChange) => boolean | Promise<boolean>;
}

let hooks: AuthHooks = {};

/**
 * Sets auth's hooks. The package has no options: it holds no path, and the
 * app's index.ts decides where each page is. Call it in the app's
 * setup/packages.ts, which the web server, the job worker and tests all run.
 *
 * @server
 */
export function configure(fns?: AuthHooks): void {
  hooks = { ...fns };
}

/*
 * A hook the app passes can query the database, and the build then makes it
 * async. Each hook is called through a function with a `@redirect` build tag
 * that names its async version, so the build awaits the call here and in
 * every caller, and the callers stay written as plain calls.
 */

/*
 * The actions a person who is not signed in may ask the app's hook for. The
 * package has none: the users page and the role editor both need a user.
 * An action listed here would still go to the hook, which decides.
 */
const PUBLIC_ACTIONS: AuthAction[] = [];

/**
 * Throws unless the app's `authorize` hook allows the current session to
 * take the action. With nobody signed in it throws an AuthError, status
 * 401, which an app answers by sending the person to sign in, and the hook
 * is not called, so no hook can allow an action to nobody. The
 * hook allows by returning `true`. With no hook, or a hook that returns
 * anything else, it throws a ForbiddenError. What the hook throws is thrown
 * as it is.
 *
 * @server
 * @redirect to=authorizeAsync
 */
export function authorize(action: AuthAction, about?: RolesChange): void {
  throw new Error("@elements/auth: authorize() is called through authorizeAsync().");
}

/** @server */
export async function authorizeAsync(action: AuthAction, about?: RolesChange): Promise<void> {
  if (!PUBLIC_ACTIONS.includes(action) && (await currentUser()) === undefined) {
    throw new AuthError();
  }

  if (!hooks.authorize) {
    throw new ForbiddenError("@elements/auth: pass an authorize function to auth.configure() to allow access.");
  }

  if ((await hooks.authorize(action, about)) !== true) {
    throw new ForbiddenError();
  }
}

/** A function that decides whether a user may be signed in now. */
export type SignInGuard = (user: User) => boolean | Promise<boolean>;

/*
 * The guards signIn asks. They are kept apart from the hooks, so a call of
 * configure() removes none: a guard belongs to the package that added it.
 */
const signInGuards: SignInGuard[] = [];

/**
 * Adds a guard that signIn asks before it starts a session. The user is
 * signed in only when every guard returns `true`. Any other answer, and a
 * throw, refuse the sign in. A package that adds a step to a sign in calls
 * it once when its module loads, so the step holds whatever the app's own
 * setup passes: `@elements/auth-two-factor` adds a guard that allows a user
 * with two-factor on only after a correct code. A guard added twice is
 * asked once.
 *
 * @server
 */
export function guardSignIn(guard: SignInGuard): void {
  if (!signInGuards.includes(guard)) {
    signInGuards.push(guard);
  }
}

/**
 * Throws an AuthError unless every sign-in guard allows the user.
 *
 * @server
 * @redirect to=checkSignInGuardsAsync
 */
export function checkSignInGuards(user: User): void {
  throw new Error("@elements/auth: checkSignInGuards() is called through checkSignInGuardsAsync().");
}

/** @server */
export async function checkSignInGuardsAsync(user: User): Promise<void> {
  for (const guard of signInGuards) {
    if ((await guard(user)) !== true) {
      throw new AuthError();
    }
  }
}

/**
 * Calls the app's `onSignIn` hook, when one was passed.
 *
 * @server
 * @redirect to=reportSignInAsync
 */
export function reportSignIn(user: User): void {
  throw new Error("@elements/auth: reportSignIn() is called through reportSignInAsync().");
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
  throw new Error("@elements/auth: reportSignOut() is called through reportSignOutAsync().");
}

/** @server */
export async function reportSignOutAsync(user: User): Promise<void> {
  if (hooks.onSignOut) {
    await hooks.onSignOut(user);
  }
}
