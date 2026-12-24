import { AuthError, ForbiddenError, Request, Response, equal, test, throws } from "@elements/app";
import * as auth from "./index";
import load from "./pages/users";
import { saveRoles } from "./rpc";

/*
 * The README's two configure calls, written here as the README prints them,
 * so the build type checks them, and the test runs each one. The README
 * names the roles "owner" and "staff", so this file writes those two names
 * and no other test file does: test files run at the same time, and two
 * that wrote the same new role names in opposite orders would each wait for
 * the other until Postgres stopped one with "deadlock detected".
 */

function configureAsSetupDoes(): void {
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
}

function configureAsHooksDoes(): void {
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
}

test("the readme's authorize hooks", () => {
  const tag = crypto.randomUUID().slice(0, 8);
  const owner = auth.createUser({ email: `owner.${tag}@readme.test`, name: "Owner", roles: ["owner"] });
  const staff = auth.createUser({ email: `staff.${tag}@readme.test`, name: "Staff", roles: ["staff"] });
  const customer = auth.createUser({ email: `customer.${tag}@readme.test`, name: "Customer" });
  const open = () => load({ params: {} } as Request, {} as Response);
  const save = () => saveRoles(customer.id, ["owner"]);

  // The Setup example: the owner and nobody else, for both actions.
  configureAsSetupDoes();

  equal(throws(open) instanceof AuthError, true);
  equal(throws(save) instanceof AuthError, true);

  for (const user of [customer, staff]) {
    auth.signIn(user.id);

    equal(throws(open) instanceof ForbiddenError, true);
    equal(throws(save) instanceof ForbiddenError, true);
  }

  auth.signIn(owner.id);
  equal(open().title, "Users");

  // The Hooks example: staff read the users, and only the owner saves roles.
  configureAsHooksDoes();

  auth.signOut();
  equal(throws(open) instanceof AuthError, true);
  equal(throws(save) instanceof AuthError, true);

  auth.signIn(customer.id);
  equal(throws(open) instanceof ForbiddenError, true);
  equal(throws(save) instanceof ForbiddenError, true);

  auth.signIn(staff.id);
  equal(open().title, "Users");
  equal(throws(save) instanceof ForbiddenError, true);

  equal(auth.findUser(customer.id)?.roles, [], "no refused call saved a role");

  auth.signIn(owner.id);
  equal(save().roles, ["owner"]);

  auth.signOut();
  auth.configure();
});

/* The body of the README's sample program. */
function sampleAsTheReadmeDoes(): string[] {
  const people = auth.sample({ ownerRoles: ["owner"] });

  return people.customers.map((user) => user.id);
}

test("the readme's sample program returns the ids of six customers, and its owner passes the readme's hook", () => {
  const ids = sampleAsTheReadmeDoes();

  equal(ids.length, 6);
  equal(ids.every((id) => auth.findUser(id)?.roles.length === 0), true);
  equal(auth.sample().owner.roles, ["owner"]);
});
