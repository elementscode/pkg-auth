import { ForbiddenError, Request, Response, test, equal } from "@elements/app";
import { configure } from "./configure";
import load from "./pages/users";
import { saveRoles } from "./rpc";
import { createUser, findUser, signIn } from "./services";

const REFUSED = "refused after a wait";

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

/** True when the call throws a ForbiddenError, which authorize throws when the hook did not return true. */
async function refused(call: () => unknown): Promise<boolean> {
  try {
    await call();
  } catch (error) {
    return error instanceof ForbiddenError;
  }

  return false;
}

/** The message of what the call throws, or "" when it throws nothing. */
async function thrown(call: () => unknown): Promise<string> {
  try {
    await call();
  } catch (error) {
    return (error as Error).message;
  }

  return "";
}

/* The tests are nested in one block so they run one after another: they
   share the hooks that configure() sets. */
test("an async authorize hook", () => {
  test("a hook that refuses after a wait refuses the users page and saveRoles, and the roles stay", async () => {
    const user = createUser({ email: "ada.async@example.test", name: "Ada", roles: [EMPLOYEE] });

    signIn(user.id);

    // A hook that reads the user's roles from the database answers late.
    configure({
      authorize: async () => {
        await Promise.resolve();

        throw new Error(REFUSED);
      },
    });

    equal(await thrown(() => load({} as Request, {} as Response)), REFUSED);
    equal(await thrown(() => saveRoles(user.id, [EMPLOYEE, ADMIN])), REFUSED);
    equal(findUser(user.id)?.roles, [EMPLOYEE]);

    configure();
  });

  test("a hook that returns nothing refuses the users page and saveRoles", async () => {
    const user = createUser({ email: "grace.nothing@example.test", name: "Grace", roles: [EMPLOYEE] });

    signIn(user.id);

    // The hook's type asks for a boolean. A hook written before that returns nothing.
    configure({ authorize: (() => {}) as unknown as () => boolean });

    equal(await refused(() => load({} as Request, {} as Response)), true);
    equal(await refused(() => saveRoles(user.id, [EMPLOYEE, ADMIN])), true);
    equal(findUser(user.id)?.roles, [EMPLOYEE]);

    configure();
  });

  test("an async hook that returns true allows the users page and saveRoles", async () => {
    const user = createUser({ email: "joan.true@example.test", name: "Joan", roles: [EMPLOYEE] });

    signIn(user.id);

    configure({
      authorize: async () => {
        await Promise.resolve();

        return true;
      },
    });

    const data = load({} as Request, {} as Response);
    const saved = saveRoles(user.id, [EMPLOYEE, ADMIN]);

    configure();

    equal(data.users.some((each) => each.id === user.id), true);
    equal(saved.roles, [ADMIN, EMPLOYEE]);
  });

  test("an async hook that returns false refuses the users page and saveRoles", async () => {
    const user = createUser({ email: "mary.false@example.test", name: "Mary", roles: [EMPLOYEE] });

    signIn(user.id);

    configure({
      authorize: async () => {
        await Promise.resolve();

        return false;
      },
    });

    equal(await refused(() => load({} as Request, {} as Response)), true);
    equal(await refused(() => saveRoles(user.id, [EMPLOYEE, ADMIN])), true);
    equal(findUser(user.id)?.roles, [EMPLOYEE]);

    configure();
  });
});
