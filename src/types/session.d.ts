/**
 * The session fields every package and the app can rely on. userId is the id
 * of the row in identity.users. roles is the user's roles at sign in.
 */
declare module "@elements/app" {
  interface SessionData {
    userId: string;
    roles: string[];
  }
}

export {};
