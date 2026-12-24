import { NotFoundError, ValidationError, equal, test, throws } from "@elements/app";
import { configure } from "./configure";
import { AuthAction, RolesChange } from "./models";
import * as rpc from "./rpc";
import { createUser, findUser, signIn } from "./services";

/*
 * Role names no other test file writes. Test files run at the same time,
 * each in its own transaction, and a new role name is held until the
 * transaction that wrote it ends. Two files that wrote the same names in
 * opposite orders would each wait for the other, and Postgres would stop
 * one with "deadlock detected".
 */
const TAG = crypto.randomUUID().slice(0, 8);
const ADMIN = `admin-${TAG}`;
const EMPLOYEE = `employee-${TAG}`;
const FINANCE = `finance-${TAG}`;

function makeUser(name: string, roles: string[] = []) {
  return createUser({ email: `${name}.${crypto.randomUUID().slice(0, 8)}@authchange.test`, name, roles });
}

/*
 * Each `@rpc` function that takes the id of a user, called with the id it
 * is given. A new `@rpc` function with no row here fails the first test.
 */
function idCalls(userId: unknown): Record<string, () => unknown> {
  return {
    saveRoles: () => rpc.saveRoles(userId as string, ["owner"]),
  };
}

/* Values that are not a user's id, each made from the id of a user. */
function notTheId(id: string): Record<string, unknown> {
  return {
    "a list holding the id": [id],
    "an object whose toString returns the id": { toString: () => id },
    "a number": 7,
    "the id with spaces around it": ` ${id} `,
    "the id in capitals": id.toUpperCase(),
    "the id in braces": `{${id}}`,
    "the id without dashes": id.replace(/-/g, ""),
  };
}

test("the change saveRoles is sent", () => {
  test("the table of id-taking rpc functions names every function src/rpc.ts exports", () => {
    equal(Object.keys(idCalls("")).sort(), Object.keys(rpc).sort());
  });

  test("the hook is asked about the user and the roles that are then written, each time it is asked", () => {
    const user = makeUser("target", [EMPLOYEE]);
    const asked: Array<RolesChange | undefined> = [];

    signIn(makeUser("caller").id);

    configure({
      authorize: (action, about) => {
        if (action === AuthAction.ManageRoles) {
          asked.push(about);
        }

        return true;
      },
    });

    const saved = rpc.saveRoles(user.id, [FINANCE, ` ${ADMIN} `, FINANCE]);

    configure();

    // The names as normalizeRoles returns them: trimmed, without repeats, in the order given.
    const change = { userId: user.id, roles: [FINANCE, ADMIN] };

    equal(asked, [change, change, change]);
    equal(saved.roles, [ADMIN, FINANCE]);
  });

  test("a hook that allows a change only for one user refuses the same change for another", () => {
    const allowed = makeUser("allowed");
    const other = makeUser("other");

    signIn(makeUser("caller").id);
    configure({ authorize: (action, about) => about?.userId === allowed.id });

    equal(rpc.saveRoles(allowed.id, [FINANCE]).roles, [FINANCE]);
    throws(() => rpc.saveRoles(other.id, [FINANCE]));

    configure();

    equal(findUser(other.id)?.roles, []);
  });

  test("a value that is not the id is refused before the hook is asked, and no role is written", () => {
    const user = makeUser("kept", [EMPLOYEE]);
    const values = notTheId(user.id);
    let asked = 0;

    signIn(makeUser("caller").id);

    configure({
      authorize: () => {
        asked++;

        return true;
      },
    });

    for (const what of Object.keys(values)) {
      const calls = idCalls(values[what]);

      for (const name of Object.keys(calls)) {
        equal(throws(calls[name]) instanceof NotFoundError, true, `${name}: ${what}`);
        equal(asked, 0, `${name}: ${what}: the hook was not asked`);
        equal(findUser(user.id)?.roles, [EMPLOYEE], `${name}: ${what}: nothing was written`);
      }
    }

    configure();
  });

  test("roles that are not a list of names are refused before the hook is asked, and no role is written", () => {
    const user = makeUser("named", [EMPLOYEE]);
    let asked = 0;

    signIn(makeUser("caller").id);

    configure({
      authorize: () => {
        asked++;

        return true;
      },
    });

    for (const roles of ["owner", [["owner"]], [7], { length: 1, 0: "owner" }, null]) {
      equal(throws(() => rpc.saveRoles(user.id, roles as unknown as string[])) instanceof ValidationError, true, JSON.stringify(roles));
    }

    configure();

    equal(asked, 0);
    equal(findUser(user.id)?.roles, [EMPLOYEE]);
  });
});
