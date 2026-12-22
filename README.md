# @elements/identity

The users of an app, the session fields that say who is signed in, and the
checks a route or an `@rpc` function calls. Other packages prove who a person
is (`@elements/password`, `@elements/two-factor`) and then call `signIn`.

## Tables

Schema `identity`.

- `identity.users`: `id`, `createdAt`, `updatedAt`, `email` (unique, stored
  lowercased), `name`, `roles` (`text[]`), `disabledAt`.

## Session fields

The package declares two fields on `SessionData`, in
`src/types/session.d.ts`:

```ts
declare module "@elements/app" {
  interface SessionData {
    userId: string;
    roles: string[];
  }
}
```

An app that installs the package gets both fields with no edit, so
`session.get("userId")` and `session.get("roles")` type check. Remove
`userId` and `userName` from the app's own `app/types/session.d.ts`:
`signIn` calls `session.login({ userId, roles })` and sets no other field.
Read the user's name from `currentUser()`. A package that adds a session
field declares it optional.

## Roles

A check names the roles it requires, and the user needs every one of them.
`requireRoles(["employee", "finance"])` passes for a user whose roles include
both.

## configure

```ts
configure(opts?: IdentityOptions, hooks?: IdentityHooks): void
```

| Option | Type | Default | Meaning |
|---|---|---|---|
| `path` | `string` | `"/account"` | The path the users page is under: `<path>/users`. |
| `signInPath` | `string` | `"/account/sign-in"` | Where `UserMenu` sends the browser after sign out. |

| Hook | Type | Meaning |
|---|---|---|
| `onSignIn` | `(user: User) => unknown` | Called by `signIn` after the session starts, in the same `db.tx()`. A throw refuses the sign in. |
| `onSignOut` | `(user: User) => unknown` | Called by `signOut` before the session ends. |
| `authorize` | `(action: IdentityAction) => unknown` | Decides who may open the users page and save roles. It is given the action and throws to refuse. Without it both throw a `ForbiddenError`. |

A hook may query the database. The package awaits each hook.

## Actions

`IdentityAction` is an enum exported from `@elements/identity` and from
`@elements/identity/models`. Each function below calls the `authorize` hook
with its action as its first statement.

| Action | Allows | Functions that pass it |
|---|---|---|
| `IdentityAction.ReadUsers` | Open the users page and read every user with their roles. | `usersPage` |
| `IdentityAction.ManageRoles` | Replace the roles of a user. | `saveRoles`, the `@rpc` function `UsersView` calls |

`signOutNow`, the `@rpc` function the sign out button of `UserMenu` calls,
ends only the caller's own session and does not call `authorize`.

## Functions

All have the `@server` build tag. Import them from `@elements/identity`.

| Function | Result |
|---|---|
| `createUser({ email, name, roles? }): User` | Adds a user. Throws a `ValidationError` for a bad email or one that exists. |
| `findUser(id): User \| undefined` | The user with an id. |
| `findUserByEmail(email): User \| undefined` | The user with an email, in any letter case. |
| `listUsers(): User[]` | Every user, oldest first. |
| `setRoles(userId, roles): User` | Replaces a user's roles. Ends that user's sessions on other devices, and gives the current session the new roles when the user is the one signed in. |
| `currentUser(): User \| undefined` | The signed-in user. Undefined when nobody is signed in or the user is disabled. |
| `requireUser(): User` | The signed-in user. Throws `AuthError` (401) without one. |
| `requireRoles(roles): User` | The signed-in user, who must have every role named. Throws `AuthError` (401) when nobody is signed in and `ForbiddenError` (403) when a role is missing. Roles are read from the session, and from the user's row when the session has none. |
| `signIn(userId): User` | Calls `session.login({ userId, roles })`, then `onSignIn`. Throws `AuthError` for a missing or disabled user. |
| `signOut(): void` | Calls `onSignOut`, then `session.logout()`. |
| `usersPage(req): UsersViewData` | The data of the users page. Calls `authorize` with `IdentityAction.ReadUsers`. |

`@elements/identity/models` exports `User`, `NewUser`, `UsersViewData`,
`normalizeEmail`, `isEmail`, `normalizeRoles` and `hasEveryRole`.

## Pages and templates

| Route | View | Page function |
|---|---|---|
| `<path>/users` | `UsersView` from `@elements/identity/templates/users-view` | `usersPage(req)` |

`UsersView` lists every user with a box to edit their roles, as role names
separated by commas. Saving calls the package's `saveRoles` RPC function,
which calls `authorize` first with `IdentityAction.ManageRoles`.

`UserMenu` from `@elements/identity/templates/user-menu` shows the user's name
and a sign out button. It takes one attribute, `user: User | undefined`, and
renders nothing without a user.

## index.ts

The `configure` call goes in the app's `setup/packages.ts`, which every process runs: the web server, the job
worker and tests. The routes go in `index.ts`.

```ts
import * as identity from "@elements/identity";
import { router as identityRouter } from "@elements/identity/router";

identity.configure(config.identity, {
  authorize: (action) => {
    switch (action) {
      case identity.IdentityAction.ReadUsers:
        identity.requireRoles(["admin"]);
        break;

      case identity.IdentityAction.ManageRoles:
        identity.requireRoles(["owner"]);
        break;
    }
  },
});

app.route("/account/users/*", identityRouter);
```

The mount is `<path>/users/*`. A mounted router answers every address under
its mount, so this line goes before a wider mount such as
`app.route("/account/*", passwordRouter)`.

To show the users page in the app's own layout, write a page that renders
the view with the page function's data:

```ts
return new html({ view: identity.usersPage(req) });
```

```ehtml
<UsersView {...view} />
```

`config.jsoc`:

```jsoc
package: {
  dependencies: {
    "@elements/identity": "^0.1.0",
  },
  local: ["@elements/*"],
},

identity: {
  path: "/account",
  signInPath: "/account/sign-in",
},
```
