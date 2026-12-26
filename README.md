![The users page: each user's name, email and roles, with a search, a filter by role and an Edit button on each row.](.github/auth.png)

# @elements/auth

The users of an app, their roles, the functions that say who is signed in,
and a page that lists the users and edits their roles.
`@elements/auth-password` adds the sign-in, sign-up and reset pages.

Install [Elements](https://elements.dev), then add this package to your app:

```bash Terminal
elements install @elements/auth
```

Or tell your agent to add `@elements/auth` to your app.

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
  authorize: (action) => {
    switch (action) {
      case auth.AuthAction.ReadUsers:
      case auth.AuthAction.ManageRoles:
        auth.requireRoles(["owner"]);

        return true;

      default:
        return false;
    }
  },
});
```

`authorize` is required. This one allows a user who holds the `owner` role
to open the users page and save roles, and refuses any other action.

### Routes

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
import "./style.css";
import type { UsersData } from "@elements/auth/pages/users";
import { Users } from "@elements/auth/pages/users/template";

<html lang="en" (
  data: UsersData,
)>
  <head><title>{data.title}</title></head>
  <body>
    <Users {data} />
  </body>
</html>
```

```css app/pages/users/style.css
@import "#app/shared/styles/page.css";
```

`<Users>` takes no `links`. It reads the queries `page`, `q` and `show=all`
from the address.

### Menu

| Path | Label | Icon |
|---|---|---|
| `/users` | Users | `user-plus` |

### Hooks

`requireRoles` reads the signed-in user's roles from the database and
throws unless the user holds each role named. The `authorize` hook of every other
`@elements` package is written with it, as a `switch` on that package's
actions:

```ts setup/packages.ts
auth.configure({
  authorize: (action) => {
    switch (action) {
      case auth.AuthAction.ReadUsers:
        auth.requireRoles(["staff"]);

        return true;

      case auth.AuthAction.ManageRoles:
        auth.requireRoles(["owner"]);

        return true;

      default:
        return false;
    }
  },
});
```

The optional hooks are `onSignIn` and `onSignOut`: see Hooks.
`elements scaffold show services` describes an app with `@elements/auth`.

### Sample Data

`elements run app/scripts/sample.ts` runs this file, and `auth.sample()`
writes an owner, three staff and six customers in development only:

```ts app/scripts/sample.ts
import "../../setup";
import * as auth from "@elements/auth";

async function main(): Promise<void> {
  console.log(auth.sample());
  process.exit(0);
}

main();
```

## Hooks

`configure(hooks?: AuthHooks): void` takes no options. The package awaits
each hook.

| Hook | Type | Meaning |
|---|---|---|
| `authorize` | `(action: AuthAction, about?: RolesChange) => boolean \| Promise<boolean>` | Only `true` allows the action. Any other value, and no hook, throw `ForbiddenError`. An error the hook throws is thrown on unchanged. With nobody signed in the package throws `AuthError` (401) and does not call the hook. For `AuthAction.ManageRoles`, `about` is `{ userId, roles }`: the id of the user whose roles change and the roles `saveRoles` then writes. |
| `onSignIn` | `(user: User) => unknown` | Called by `signIn` after the session starts, in the same `db.tx()`. A throw refuses the sign in. |
| `onSignOut` | `(user: User) => unknown` | Called by `signOut` before the session ends. |

`User` has `id` (a UUID), `email` (lowercased, unique), `name`, `roles` (the
names of the user's roles, in name order), `disabledAt` (a date or null),
`createdAt` and `updatedAt`.

## Pages

| Import | Exports |
|---|---|
| `@elements/auth/pages/users` | `load` (default) and `UsersData` |
| `@elements/auth/pages/users/template` | `<Users>` |

The page lists the users who hold a role, fifty to a page. `show=all` lists
every user and `q` searches names and emails. Edit on a row changes that
user's roles, and a name that is not a role yet creates the role. The page
has no form that adds, disables or deletes a user.

## API

Each function has the `@server` build tag and is imported from
`@elements/auth`.

| Function | Result |
|---|---|
| `createUser({ email, name, roles? }): User` | Adds a user, and creates a role that does not exist yet. `email` is the address of one mailbox, at most 254 characters. Throws `ValidationError` for any other text or an email that exists. Sets no password and sends no email. |
| `sample(options?): SamplePeople` | Adds sample users and returns `{ owner, staff, customers, all, created }`: one `User`, three lists of them, and how many this call added. Options: `{ staff = 3, customers = 6, ownerRoles = [], staffRoles = [] }`, with at most 8 staff and 20 customers. Each user has an invented name and an address at `example.test`. A customer holds no role, and no role is created unless one is passed. A user is found by email, so a second call adds nobody and returns the same users. It sets no password, and throws `ForbiddenError` on a deploy machine. |
| `findUser(id): User \| undefined` | The user with an id. |
| `findUserByEmail(email): User \| undefined` | The user with an email, in any letter case. |
| `listUsers(): User[]` | Every user, oldest first. |
| `listUsersPage(page = 1): UsersPage` | Fifty users, oldest first. |
| `findUsersPage({ search?, withRole?, page? }): UsersPage` | Fifty users in name order. `search` matches a name or an email, and `withRole` keeps the users who hold a role. |
| `hasUsers(): boolean` | True when at least one user exists. |
| `listRoles(): string[]` | The name of every role. A role stays after the last user loses it. |
| `setRoles(userId, roles): User` | Replaces a user's roles, and creates a role that does not exist yet. Throws `NotFoundError` for an unknown id. |
| `currentUser(): User \| undefined` | The signed-in user. Undefined when nobody is signed in or the user is disabled. |
| `requireUser(): User` | The signed-in user. Throws `AuthError` (401) without one. |
| `requireRoles(roles): User` | The signed-in user, who must hold every role named. Throws `AuthError` (401) when nobody is signed in and `ForbiddenError` (403) when a role is missing. |
| `signIn(userId): User` | Calls `session.login(user.id)`, then `onSignIn`. Throws `AuthError` for a missing or disabled user. Checks no password or code. |
| `guardSignIn(guard): void` | Adds `guard: (user: User) => boolean \| Promise<boolean>`, which `signIn` asks before it starts a session. Only `true` from every guard signs the user in, and any other answer throws `AuthError`. A package that adds a step to a sign in calls it when its module loads, and `configure` removes no guard. |
| `signOut(): void` | Calls `onSignOut`, then `session.logout()`. |
| `newToken(): string` | A random token for a link, 32 bytes as URL-safe text. |
| `hashToken(token): string` | The SHA-256 of a token in hex. |

`currentUser`, `requireUser` and `requireRoles` read the user from the
database on each call, so a removed role or a disabled user is refused on
the next request. No function sets `disabledAt` or deletes a user: an app
sets `auth.users.disabledAt` in its own query.

`@elements/auth/models` exports the types and `normalizeEmail`, `isEmail`,
`normalizeRoles`, `hasEveryRole` and `roleLabel`. `isEmail` has the
`@server` build tag: it calls `isEmailAddress` of `@elements/app`, then
refuses a display name, so a user's email is the address alone.

## Permissions

| Action | Allows |
|---|---|
| `AuthAction.ReadUsers` | Open the users page. |
| `AuthAction.ManageRoles` | Save a user's roles. The `@rpc` function `saveRoles` refuses a change that leaves the caller without this action, and two calls at the same moment run one after the other. |

## Tables

Schema `auth`. The package has no enum column.

| Table | Columns | Keys and references |
|---|---|---|
| `auth.users` | `id`, `createdAt`, `updatedAt`, `email`, `name`, `disabledAt` | Primary key `id`. `email` is unique, trimmed and lowercased. |
| `auth.roles` | `id`, `createdAt`, `updatedAt`, `name` | Primary key `id`. `name` is unique. |
| `auth.userRoles` | `userId`, `roleId`, `createdAt`, `updatedAt` | Primary key `(userId, roleId)`. `userId` references `auth.users` with `on delete cascade`, `roleId` references `auth.roles` with `on delete restrict`. |

The Postgres function `auth.countFailure` counts wrong passwords and codes
for `@elements/auth-password` and `@elements/auth-two-factor`.
