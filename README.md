# @elements/auth

The users of an app, the functions that say who is signed in, and the
checks a route or an `@rpc` function calls. Other packages prove who a person
is (`@elements/auth-password`, `@elements/auth-two-factor`) and then call `signIn`.

## Add to an App

The examples are copied from the reference app `apps/services`, except where
a line says otherwise.

### Install

```bash Terminal
elements install @elements/auth
```

### Config Keys

The package reads one section of the app's `config.jsoc`. Every key has a
default and works in development and in production as written here. No key
holds a secret.

```jsoc config.jsoc
auth: {
  path: "/b",
  signInPath: "/account/sign-in",
  afterSignIn: "/b",
},
```

`path` is the path the users page is under: the page is routed at
`<path>/users`, and its links to the next page of users start with `path`.
`signInPath` is the path of the app's sign-in page. `afterSignIn` is the page
a person is sent to after signing in. `apps/services` sets it to
`/account/continue`, a route of its own that sends staff to `/b` and a client
to `/portal`.

### The `configure` Call

The call goes in `setup/packages.ts`, which the web server, the job worker
and tests all run.

```ts setup/packages.ts
import config from "#config";
import * as auth from "@elements/auth";
import { authorizeAuth } from "#app/shared/guard";

auth.configure(config.auth, {
  authorize: authorizeAuth,
});
```

### Routes and Menu Entries

The package has one page, the users page. The app shows it from a page of its
own, which holds `<html>` and the app's layout. `shellFor`, `Shell`,
`SiteLayout` and the favicon are files of `apps/services`.

```ts app/pages/users/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/auth/pages/users";
import { shellFor } from "#app/shared/shell";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
```

```ehtml app/pages/users/template.ehtml
import "./style.css";
import favicon from "#app/shared/assets/favicons/favicon.svg";
import type { UsersData } from "@elements/auth/pages/users";
import { Users } from "@elements/auth/pages/users/template";
import { Shell } from "#app/shared/site";
import { SiteLayout } from "#app/shared/templates/site-layout";

<html lang="en" class="page-users" (
  shell: Shell = { sidebarOpen: true, userName: "" },
  data: UsersData,
)>
  <head>
    <title>{data.title}</title>
    <meta name="description" content="Every user and their roles.">
    <link rel="icon" type="image/svg+xml" href={favicon} />
  </head>
  <body>
    <SiteLayout {shell} active="users">
      <Users {data} />
    </SiteLayout>
  </body>
</html>
```

The route goes in `index.ts`:

```ts index.ts
import users from "#app/pages/users";

app.route("/b/users", users);
```

The menu entry, in the form of the menu list in
`app/shared/templates/site-layout/index.ehtml`:

```ts app/shared/templates/site-layout/index.ehtml
{ page: "users", label: "Users", href: "/b/users", icon: "user-plus", audience: "owner" },
```

The app sends a person who is not signed in to the sign-in page with one
middleware in `index.ts`. `isPublic`, `isBusiness` and `rememberDestination`
are functions of `apps/services` in `app/shared/routes.ts`.

```ts index.ts
import { App, redirect, session } from "@elements/app";
import config from "#config";
import { requireStaff } from "#app/shared/guard";
import { isBusiness, isPublic, rememberDestination } from "#app/shared/routes";

const app = new App();

app.use((req, res, next) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (isPublic(url.pathname)) {
    next();

    return;
  }

  if (!session.isLoggedIn()) {
    rememberDestination(res, url.pathname + url.search);
    redirect(config.auth.signInPath);

    return;
  }

  if (isBusiness(url.pathname)) {
    requireStaff();
  }

  next();
});
```

### Hooks

`authorize` decides who may open the users page and save roles. The package
allows an action only when the hook returns `true`. The app keeps one table
of roles for each action and checks it with `requireRoles`, which throws when
nobody is signed in or a role is missing.

```ts app/shared/access.ts
/** The roles every page of the business application requires. */
export const STAFF = ["staff"];

/** The roles the users page requires. */
export const OWNER = ["staff", "owner"];
```

```ts app/shared/guard.ts
import * as auth from "@elements/auth";
import { AuthAction } from "@elements/auth/models";
import { OWNER, STAFF } from "./access";

const AUTH: Record<AuthAction, string[]> = {
  [AuthAction.ReadUsers]: OWNER,
  [AuthAction.ManageRoles]: OWNER,
};

/** @server */
export function authorizeAuth(action: AuthAction): boolean {
  auth.requireRoles(AUTH[action]);

  return true;
}

/** @server */
export function requireStaff(): void {
  auth.requireRoles(STAFF);
}
```

Every other package's `authorize` hook is written the same way: a table typed
`Record<<Package>Action, string[]>` and a function that calls
`auth.requireRoles` and returns `true`.

Another package reads the signed-in user through `currentUser`. The tasks
package of `apps/services` gets the id of the signed-in user from this hook
in `setup/packages.ts`:

```ts setup/packages.ts
currentUserId: () => auth.currentUser()?.id ?? null,
```

`onSignIn` is called after the session starts, and a throw refuses the sign
in. `onSignOut` is called before the session ends. No reference app passes
them. This example is compiled and run by the package's test
`src/readme.test.ts`:

```ts setup/packages.ts
import { ForbiddenError } from "@elements/app";

auth.configure(config.auth, {
  onSignIn: (user) => {
    if (!user.roles.includes("staff")) {
      throw new ForbiddenError();
    }
  },

  onSignOut: (user) => {
    console.log(`${user.email} signed out`);
  },
});
```

`@elements/auth-password` adds the sign-in, sign-up and reset pages, and
`@elements/auth-two-factor` adds a code from an authenticator app. Both call
`signIn` of this package.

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
"Add to an App" at the top of this page has the app's page and its route.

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
