# @elements/auth

The users of an app, the functions that say who is signed in, and the
checks a route or an `@rpc` function calls. Other packages prove who a person
is (`@elements/auth-password`, `@elements/auth-two-factor`) and then call `signIn`.

## Tables

Schema `auth`.

| Table | Columns | Keys and references |
|---|---|---|
| `auth.users` | `id`, `createdAt`, `updatedAt`, `email`, `name`, `disabledAt` | Primary key `id`. `email` is unique, and a check refuses an email that is not trimmed and lowercased. `name` has no default. |
| `auth.roles` | `id`, `createdAt`, `updatedAt`, `name` | Primary key `id`. `name` is unique, and a check refuses an empty name and a name with spaces around it. |
| `auth.userRoles` | `userId`, `roleId`, `createdAt`, `updatedAt` | Primary key `(userId, roleId)`. `userId` references `auth.users` with `on delete cascade`. `roleId` references `auth.roles` with `on delete restrict`, so Postgres refuses to delete a role that a user holds. |

A role is a row of `auth.roles`. A user holds a role when
`auth.userRoles` has a row with the user's id and the role's id. The
functions take and return role names. `User.roles` is the list of names of
the roles the user holds, in name order.

The package has no enum column. `AuthAction` is a TypeScript enum that is
passed to the `authorize` hook and is not stored.

## The Lock Rule

`auth.countFailure(failedCount, lastFailedAt, lockedUntil, maxFailures, lockMinutes)`
is a Postgres function that `@elements/auth-password` and `@elements/auth-two-factor`
both call when they count a wrong password or a wrong code. The first three
arguments are the values the caller has stored. It returns `nextFailedCount`
and `nextLockedUntil`, the two values the caller stores after one more
failure:

- When `lockedUntil` is in the future, both values are returned as they are
  stored. No failure shortens or removes a lock.
- When `lastFailedAt` is more than `lockMinutes` ago, the count starts again
  at 1 and there is no lock.
- When the failure is number `maxFailures`, the count goes to 0 and
  `nextLockedUntil` is `lockMinutes` from now.
- Otherwise the count goes up by 1 and there is no lock.

The rule is written in this one function, so a change to the rule changes
both packages. A caller checks the lock, checks the answer and stores the
two values while it holds a lock on the row it counts in, so wrong answers
sent at the same moment are counted one after the other.

## The session

The session holds the id of the signed-in user and nothing else. `signIn`
calls `session.login(user.id)`. The user's name and roles are read from
the database each time `currentUser()`, `requireUser()` or
`requireRoles()` is called, so a role that is removed, or a user who is
disabled, is refused on the next request on every device. An app reads the
user through these functions and edits no session type file.

## Roles

A check names the roles it requires, and the user needs every one of them.
`requireRoles(["employee", "finance"])` passes for a user whose roles include
both.

`createUser` and `setRoles` take role names. A name that is not a row of
`auth.roles` yet becomes one in the same transaction. `listRoles()`
returns the name of every role. A role stays in `auth.roles` after the
last user loses it.

## configure

```ts
configure(opts?: AuthOptions, hooks?: AuthHooks): void
```

| Option | Type | Default | Meaning |
|---|---|---|---|
| `path` | `string` | `"/account"` | The path the users page is under: `<path>/users`. |
| `signInPath` | `string` | `"/account/sign-in"` | The path of the app's sign-in page. `@elements/auth-password` and `@elements/auth-two-factor` link to it. |
| `afterSignIn` | `string` | `"/"` | Where a person is sent after signing in. `@elements/auth-password` and `@elements/auth-two-factor` both read it, so an app sets it once. |

`authOptions()` returns the three values.

| Hook | Type | Meaning |
|---|---|---|
| `onSignIn` | `(user: User) => unknown` | Called by `signIn` after the session starts, in the same `db.tx()`. A throw refuses the sign in. |
| `onSignOut` | `(user: User) => unknown` | Called by `signOut` before the session ends. |
| `authorize` | `(action: AuthAction) => boolean \| Promise<boolean>` | Decides who may open the users page and save roles. It is given the action and must return `true` to allow it. Any other value, and no hook, throw a `ForbiddenError`. What the hook throws is thrown as it is, so an `AuthError` still sends a person who is not signed in to sign in. |

A hook may query the database. The package awaits each hook.

## Actions

`AuthAction` is an enum exported from `@elements/auth` and from
`@elements/auth/models`. Each function below calls the `authorize` hook
with its action as its first statement.

| Action | Allows | Functions that pass it |
|---|---|---|
| `AuthAction.ReadUsers` | Open the users page and read every user with their roles. | `load` of the users page |
| `AuthAction.ManageRoles` | Replace the roles of a user. | `saveRoles`, the `@rpc` function the `Users` template calls |

## Functions

All have the `@server` build tag. Import them from `@elements/auth`.

| Function | Result |
|---|---|
| `createUser({ email, name, roles? }): User` | Adds a user with the roles named, and creates a role that does not exist yet. Throws a `ValidationError` for a bad email or one that exists. |
| `findUser(id): User \| undefined` | The user with an id. |
| `findUserByEmail(email): User \| undefined` | The user with an email, in any letter case. |
| `listUsers(): User[]` | Every user, oldest first. |
| `listUsersPage(page = 1): UsersPage` | One page of the users, oldest first, fifty to a page: `users`, `total`, `page`, `pageSize` and `pages`. |
| `hasUsers(): boolean` | True when at least one user exists. It reads one row. |
| `listRoles(): string[]` | The name of every role, in name order. |
| `setRoles(userId, roles): User` | Replaces a user's roles, and creates a role that does not exist yet. Throws a `NotFoundError` for an id that is not a user. Roles are read from the database on every call, so the new roles apply on the user's next request on every device. |
| `currentUser(): User \| undefined` | The signed-in user. Undefined when nobody is signed in or the user is disabled. |
| `requireUser(): User` | The signed-in user. Throws `AuthError` (401) without one. |
| `requireRoles(roles): User` | The signed-in user, who must have every role named. Throws `AuthError` (401) when nobody is signed in and `ForbiddenError` (403) when a role is missing. |
| `signIn(userId): User` | Calls `session.login(user.id)`, then `onSignIn`. Throws `AuthError` for a missing or disabled user. |
| `signOut(): void` | Calls `onSignOut`, then `session.logout()`. |
| `authOptions(): Required<AuthOptions>` | The options `configure` was given, with the defaults. |
| `newToken(): string` | A new random token for a link, 32 bytes as URL-safe text. |
| `hashToken(token): string` | The SHA-256 of a token in hex, which a table keeps in place of the token. |

`@elements/auth/models` exports `User`, `NewUser`, `UsersPage`,
`normalizeEmail`, `isEmail`, `normalizeRoles` and `hasEveryRole`.

## Pages and templates

The package has no `<html>` page and no router. Each page is a folder with a
`load` function and a template, and the app routes it from a page of its own.

| Page folder | Tag | Data type | Path an app routes it at | What `load` checks |
|---|---|---|---|---|
| `pages/users` | `<Users>` | `UsersData` | `<path>/users` | `authorize(AuthAction.ReadUsers)` |

`load(req, res)` is the default export of `@elements/auth/pages/users`,
and `UsersData` is exported from the same file. `<Users>` is exported from
`@elements/auth/pages/users/template` and takes one attribute, `data`.
`UsersData` has a `title` for the app's `<title>`, the `path` option, one
page of `users` with `total`, `page`, `pageSize` and `pages` from
`listUsersPage()`, and
`roles` from `listRoles()`. The page is the `page` value of the query, and
the links to the other pages start with the `path` option:
`<path>/users?page=2`.

`<Users>` draws a `PageHeader` with `data.title`, then a `TableFrame` from
`@elements/ui` with one row for each user of the page and the links to the
other pages under the rows. Each row has a `TagsInput` that holds the
user's roles. The box suggests the roles in `data.roles` as the person
types, and a name that is not a role yet can be typed and added. Saving
creates the role. Saving calls the package's `saveRoles` RPC function,
which calls `authorize` first with `AuthAction.ManageRoles`.

## The app's files

The `configure` call goes in the app's `setup/packages.ts`, which every process runs: the web server, the job
worker and tests.

```ts
import * as auth from "@elements/auth";

auth.configure(config.auth, {
  authorize: (action) => {
    switch (action) {
      case auth.AuthAction.ReadUsers:
        auth.requireRoles(["admin"]);
        break;

      case auth.AuthAction.ManageRoles:
        auth.requireRoles(["owner"]);
        break;
    }

    return true;
  },
});
```

`requireRoles` throws when the user lacks a role. The hook returns `true`
after it, because the package allows the action only when the hook returns
`true`.

The users page is a page of the app, in the app's own layout:

```ts
// app/pages/account/users/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/auth/pages/users";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    data: load(req, res),
  });
}
```

```ehtml
// app/pages/account/users/template.ehtml
import type { UsersData } from "@elements/auth/pages/users";
import { Users } from "@elements/auth/pages/users/template";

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
    "@elements/auth": "^0.1.0",
  },
  local: ["@elements/*"],
},

auth: {
  path: "/account",
  signInPath: "/account/sign-in",
  afterSignIn: "/",
},
```
