# @elements/identity

The users of an app, the functions that say who is signed in, and the
checks a route or an `@rpc` function calls. Other packages prove who a person
is (`@elements/password`, `@elements/two-factor`) and then call `signIn`.

## Tables

Schema `identity`.

- `identity.users`: `id`, `createdAt`, `updatedAt`, `email` (unique, stored
  lowercased), `name`, `roles` (`text[]`), `disabledAt`.

## The session

The session holds the id of the signed-in user and nothing else. `signIn`
calls `session.login(user.id)`. The user's name and roles are read from
`identity.users` each time `currentUser()`, `requireUser()` or
`requireRoles()` is called, so a role that is removed, or a user who is
disabled, is refused on the next request on every device. An app reads the
user through these functions and edits no session type file.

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
| `IdentityAction.ReadUsers` | Open the users page and read every user with their roles. | `load` of the users page |
| `IdentityAction.ManageRoles` | Replace the roles of a user. | `saveRoles`, the `@rpc` function the `Users` template calls |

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
| `setRoles(userId, roles): User` | Replaces a user's roles. Roles are read from the user's row on every call, so the new roles apply on the user's next request on every device. |
| `currentUser(): User \| undefined` | The signed-in user. Undefined when nobody is signed in or the user is disabled. |
| `requireUser(): User` | The signed-in user. Throws `AuthError` (401) without one. |
| `requireRoles(roles): User` | The signed-in user, who must have every role named. Throws `AuthError` (401) when nobody is signed in and `ForbiddenError` (403) when a role is missing. |
| `signIn(userId): User` | Calls `session.login(user.id)`, then `onSignIn`. Throws `AuthError` for a missing or disabled user. |
| `signOut(): void` | Calls `onSignOut`, then `session.logout()`. |

`@elements/identity/models` exports `User`, `NewUser`,
`normalizeEmail`, `isEmail`, `normalizeRoles` and `hasEveryRole`.

## Pages and templates

The package has no `<html>` page and no router. Each page is a folder with a
`load` function and a template, and the app routes it from a page of its own.

| Page folder | Tag | Data type | Path an app routes it at | What `load` checks |
|---|---|---|---|---|
| `pages/users` | `<Users>` | `UsersData` | `<path>/users` | `authorize(IdentityAction.ReadUsers)` |

`load(req, res)` is the default export of `@elements/identity/pages/users`,
and `UsersData` is exported from the same file. `<Users>` is exported from
`@elements/identity/pages/users/template` and takes one attribute, `data`.
`UsersData` has a `title` for the app's `<title>`.

`<Users>` lists every user with a box to edit their roles, as role names
separated by commas. Saving calls the package's `saveRoles` RPC function,
which calls `authorize` first with `IdentityAction.ManageRoles`.

`UserMenu` from `@elements/identity/templates/user-menu` shows the user's name
and a sign out button. It takes one attribute, `user: User | undefined`, and
renders nothing without a user.

## The app's files

The `configure` call goes in the app's `setup/packages.ts`, which every process runs: the web server, the job
worker and tests.

```ts
import * as identity from "@elements/identity";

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
```

The users page is a page of the app, in the app's own layout:

```ts
// app/pages/account/users/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/identity/pages/users";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    data: load(req, res),
  });
}
```

```ehtml
// app/pages/account/users/template.ehtml
import type { UsersData } from "@elements/identity/pages/users";
import { Users } from "@elements/identity/pages/users/template";

<html lang="en" (
  data: UsersData,
)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <main class="container">
      <Users {data} />
    </main>
  </body>
</html>
```

The route goes in `index.ts`:

```ts
import users from "#app/pages/account/users";

app.route("/account/users", users);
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
