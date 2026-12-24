import { AuthError, Request, Response, db, equal, test, throws } from "@elements/app";
import { configure } from "./configure";
import load from "./pages/users";
import * as rpc from "./rpc";
import { createUser, findUser, signIn } from "./services";

/*
 * Every function of the package a browser can reach: the `load` of each
 * page and each `@rpc` function. The package has no live handler and no
 * route. Each needs a signed-in user. A new `@rpc` function with no row
 * here fails the first test.
 */
const PAGES: Record<string, () => unknown> = {
  users: () => load({ query: { show: "all" } } as unknown as Request, {} as Response),
};

function rpcCalls(userId: string): Record<string, () => unknown> {
  return {
    saveRoles: () => rpc.saveRoles(userId, ["owner"]),
  };
}

/* How many rows the package's tables hold, as one line. */
function rowCounts(): string {
  const row = db.query<{ users: number; roles: number; held: number }>`
    select
      (select count(*)::int from auth.users) as users,
      (select count(*)::int from auth.roles) as roles,
      (select count(*)::int from auth.userRoles) as held
  `.firstOrThrow();

  return `${row.users} users, ${row.roles} roles, ${row.held} held`;
}

test("with nobody signed in", () => {
  test("the table of rpc functions names every function src/rpc.ts exports", () => {
    equal(Object.keys(rpcCalls("")).sort(), Object.keys(rpc).sort());
  });

  test("a hook that allows everything is not asked, and every page and rpc function refuses and writes nothing", () => {
    const user = createUser({ email: `out.${crypto.randomUUID().slice(0, 8)}@auth.test`, name: "Out" });
    const calls = { ...PAGES, ...rpcCalls(user.id) };
    let asked = 0;

    configure({
      authorize: () => {
        asked++;

        return true;
      },
    });

    const before = rowCounts();

    for (const name of Object.keys(calls)) {
      const error = throws(calls[name]);

      equal(error instanceof AuthError, true, `${name} refuses with an AuthError`);
      equal((error as AuthError).statusCode, 401, `${name} answers 401`);
    }

    equal(asked, 0, "the hook was not called");
    equal(rowCounts(), before);
    equal(findUser(user.id)?.roles, []);

    configure();
  });

  test("with no hook configured, nobody signed in is still answered with an AuthError", () => {
    const calls = { ...PAGES, ...rpcCalls("00000000-0000-7000-8000-000000000000") };

    configure();

    for (const name of Object.keys(calls)) {
      equal(throws(calls[name]) instanceof AuthError, true, name);
    }
  });

  test("a disabled user who is still signed in is nobody: the hook is not asked", () => {
    const tag = crypto.randomUUID().slice(0, 8);

    // The role name is one no other test file writes: test files run at the
    // same time, and a new role name is held until the transaction ends.
    const user = createUser({ email: `gone.${tag}@auth.test`, name: "Gone", roles: [`owner-${tag}`] });
    const calls = { ...PAGES, ...rpcCalls(user.id) };
    let asked = 0;

    signIn(user.id);

    db.query`
      update auth.users
      set disabledAt = now()
      where id = ${user.id}
    `;

    configure({
      authorize: () => {
        asked++;

        return true;
      },
    });

    for (const name of Object.keys(calls)) {
      equal(throws(calls[name]) instanceof AuthError, true, `${name} refuses`);
    }

    equal(asked, 0);

    configure();
  });
});
