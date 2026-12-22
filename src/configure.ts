import { User } from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.identity`.
 */
export interface IdentityOptions {
  /** The path the app mounts `router` at. Links in the pages start with it. */
  path?: string;

  /** Where a person who is not signed in is sent, and where sign out leads. */
  signInPath?: string;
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
  onSignIn?: (user: User) => void;

  /** Called before the session of the user is ended, inside one `db.tx()`. */
  onSignOut?: (user: User) => void;

  /**
   * Decides whether the current session may use identity's own pages, the
   * user list and the role editor. It throws to refuse. With no `authorize`
   * passed, they refuse.
   */
  authorize?: () => void;
}

const DEFAULTS: Required<IdentityOptions> = {
  path: "/account",
  signInPath: "/account/sign-in",
};

let options: Required<IdentityOptions> = DEFAULTS;

let hooks: IdentityHooks = {};

/**
 * Sets identity's options and hooks. Call it in the app's index.ts before
 * `app.start(config)`.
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

/** @server */
export function identityHooks(): IdentityHooks {
  return hooks;
}

/**
 * Throws unless the app's `authorize` hook allows the current session.
 *
 * @server
 */
export function authorize(): void {
  if (!hooks.authorize) {
    throw new Error("@elements/identity: pass an authorize function to identity.configure() to allow access.");
  }

  hooks.authorize();
}
