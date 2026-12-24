# @elements/auth

The users of an app, their roles and permissions, the functions that say who is signed in, and
a page that lists the users and edits their roles. `@elements/auth-password`
and `@elements/auth-two-factor` prove who a person is and then call `signIn`.

## Integration

### Install

```bash Terminal
elements install @elements/auth
```

### Config Keys

The package reads no key of `config.jsoc`.

### Setup

```ts setup/packages.ts
import * as auth from "@elements/auth";

auth.configure({
  authorize: () => auth.currentUser() !== undefined,
});
```

This `authorize` allows every signed-in user to open the users page and save
roles. Hooks below has the check by role. The package has no sign-in page:
`@elements/auth-password` adds the sign-in, sign-up and reset pages.

### Routes

The package has one page, the users page, and it works by itself.

```ts index.ts
import users from "#app/pages/users";

app.route("/users", users);
```

```ts app/pages/users/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/auth/pages/users";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/users/template.ehtml
import "#app/shared/styles/page.css";
import type { UsersData } from "@elements/auth/pages/users";
import { Users } from "@elements/auth/pages/users/template";

<html lang="en" (
  data: UsersData,
)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <Users {data} />
  </body>
</html>
```

`<Users>` takes no `links`. Its search, its choice of users and its links to
the other pages of the list are queries on the address the browser is on,
such as `?page=2&q=ada&show=all`.

### Menu

| Path | Label | Icon |
|---|---|---|
| `/users` | Users | `user-plus` |

### Hooks

`authorize` is the one hook the package needs. This one allows a user who
holds the `owner` role. `requireRoles` throws `AuthError` when nobody is
signed in and `ForbiddenError` when the role is missing.

```ts setup/packages.ts
auth.configure({
  authorize: () => {
    auth.requireRoles(["owner"]);

    return true;
  },
});
```

The `authorize` hook of every other `@elements` package is written the same
way, with `auth.requireRoles` or `auth.currentUser`.

`elements scaffold show services` describes the services scaffold, which uses
this package in `setup/packages.ts` and `app/pages/users/template.ehtml`.

## Hooks

`configure(hooks?: AuthHooks): void` takes no options. The package awaits
each hook, so a hook may query the database.

| Hook | Type | Meaning |
|---|---|---|
| `authorize` | `(action: AuthAction) => boolean \| Promise<boolean>` | Decides who may open the users page and save roles. Only `true` allows the action. Any other value, and no hook, throw `ForbiddenError`. An error the hook throws is thrown on unchanged. |
| `onSignIn` | `(user: User) => unknown` | Called by `signIn` after the session starts, in the same `db.tx()`. A throw refuses the sign in. |
| `onSignOut` | `(user: User) => unknown` | Called by `signOut` before the session ends. |

A hook is given a `User`, and `currentUser`, `requireUser` and `requireRoles`
return one:

```ts
interface User {
  id: string;               // a UUID
  createdAt: Date;
  updatedAt: Date;
  email: string;            // lowercased, unique
  name: string;
  roles: string[];          // the names of the roles the user holds, in name order
  disabledAt: Date | null;  // set when the user may no longer sign in
}
```

## Pages

`pages/users` holds `<Users>` and `UsersData`. `UsersData` has `title`, one
page of `users` with `total`, `page`, `pageSize` and `pages`, the `search`
text and `withRole` of the query, and `roles`, the name of every role.

The page lists the users in name order, fifty to a page, with the count of
the users listed under its title. It opens on the users who hold a role.
The query `show=all` lists every user, and `q` finds text in a name or an
email. Each row shows the user's roles as badges. A role has only its name,
so a badge writes the name with a capital and with each dash or underscore
as a space: `account-manager` is "Account manager".

Edit on a row opens a dialog with a `TagsInput` of that user's roles. A
name that is not a role yet can be typed, and saving creates the role.
`saveRoles` refuses a change that would take away the caller's own right to
manage roles, so the last person who can manage roles cannot be removed. The
page edits roles only. It has no form that adds, disables or deletes a user.

## API

Each function has the `@server` build tag and is imported from
`@elements/auth`. An id is a UUID.

| Function | Result |
|---|---|
| `createUser({ email, name, roles? }): User` | Adds a user with the roles named, and creates a role that does not exist yet. Throws `ValidationError` for a bad email or one that exists. Sets no password and sends no email: `setPassword` and `resetEmailData` of `@elements/auth-password` do. |
| `findUser(id): User \| undefined` | The user with an id. |
| `findUserByEmail(email): User \| undefined` | The user with an email, in any letter case. |
| `listUsers(): User[]` | Every user, oldest first. |
| `listUsersPage(page = 1): UsersPage` | One page of the users, oldest first, fifty to a page. |
| `findUsersPage({ search?, withRole?, page? }): UsersPage` | One page of the users in name order, fifty to a page. `search` keeps the users whose name or email holds the text, and `withRole` keeps the users who hold a role. `total` counts the users kept. |
| `hasUsers(): boolean` | True when at least one user exists. |
| `listRoles(): string[]` | The name of every role, in name order. A role stays after the last user loses it. |
| `setRoles(userId, roles): User` | Replaces a user's roles, and creates a role that does not exist yet. Throws `NotFoundError` for an id that is not a user. |
| `currentUser(): User \| undefined` | The signed-in user. Undefined when nobody is signed in or the user is disabled. |
| `requireUser(): User` | The signed-in user. Throws `AuthError` (401) without one. |
| `requireRoles(roles): User` | The signed-in user, who must hold every role named. Throws `AuthError` (401) when nobody is signed in and `ForbiddenError` (403) when a role is missing. |
| `signIn(userId): User` | Calls `session.login(user.id)`, then `onSignIn`. Throws `AuthError` for a missing or disabled user. Checks no password or code: the caller has already proved who the person is. |
| `signOut(): void` | Calls `onSignOut`, then `session.logout()`. |
| `newToken(): string` | A new random token for a link, 32 bytes as URL-safe text. |
| `hashToken(token): string` | The SHA-256 of a token in hex, which a table keeps in place of the token. |

The session holds the id of the signed-in user and nothing else.
`currentUser`, `requireUser` and `requireRoles` read the user's name and
roles from the database on each call, so a removed role or a disabled user
is refused on the next request on every device. No function of the package
sets `disabledAt` or deletes a user. An app that disables a user sets
`auth.users.disabledAt` in its own query.

`@elements/auth/models` exports `AuthAction`, `User`, `NewUser`, `UsersPage`,
`UsersFilter`, `normalizeEmail`, `isEmail`, `normalizeRoles`, `hasEveryRole`
and `roleLabel`.

## Permissions

`AuthAction` is exported from `@elements/auth` and `@elements/auth/models`.

| Action | Allows | Functions that pass it |
|---|---|---|
| `AuthAction.ReadUsers` | Open the users page and read every user with their roles. | `load` of the users page |
| `AuthAction.ManageRoles` | Replace the roles of a user. | `saveRoles`, the `@rpc` function `<Users>` calls. It asks the hook again after the write and undoes a change that leaves the caller refused. |

## Tables

Schema `auth`.

| Table | Columns | Keys and references |
|---|---|---|
| `auth.users` | `id`, `createdAt`, `updatedAt`, `email`, `name`, `disabledAt` | Primary key `id`, a UUID. `email` is unique, and a check refuses an email that is not trimmed and lowercased. |
| `auth.roles` | `id`, `createdAt`, `updatedAt`, `name` | Primary key `id`. `name` is unique, and a check refuses an empty name and a name with spaces around it. |
| `auth.userRoles` | `userId`, `roleId`, `createdAt`, `updatedAt` | Primary key `(userId, roleId)`. `userId` references `auth.users` with `on delete cascade`. `roleId` references `auth.roles` with `on delete restrict`. |

The package has no enum column. `User.roles` is the list of names of the
roles the user holds, in name order.

`auth.countFailure(failedCount, lastFailedAt, lockedUntil, maxFailures, lockMinutes)`
is a Postgres function that `@elements/auth-password` and
`@elements/auth-two-factor` call to count a wrong password or a wrong code.
It returns `nextFailedCount` and `nextLockedUntil`, the two values the caller
stores after one more failure. Failure number `maxFailures` sets the count
to 0 and a lock of `lockMinutes`. A failure more than `lockMinutes` after
the one before starts the count again at 1. No failure shortens a lock.
