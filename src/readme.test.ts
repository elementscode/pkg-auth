import { AuthError, ForbiddenError, Request, Response, equal, test, throws } from "@elements/app";
import * as auth from "./index";
import load from "./pages/users";

/*
 * The README's two configure calls, written here as the README prints them,
 * so the build type checks them, and the test runs each one.
 */

function configureAsSetupDoes(): void {
  auth.configure({
    authorize: () => auth.currentUser() !== undefined,
  });
}

function configureAsHooksDoes(): void {
  auth.configure({
    authorize: () => {
      auth.requireRoles(["owner"]);

      return true;
    },
  });
}

test("the readme's authorize hooks", () => {
  const tag = crypto.randomUUID().slice(0, 8);
  const owner = auth.createUser({ email: `owner.${tag}@readme.test`, name: "Owner", roles: ["owner"] });
  const staff = auth.createUser({ email: `staff.${tag}@readme.test`, name: "Staff", roles: ["staff"] });
  const open = () => load({ params: {} } as Request, {} as Response);

  configureAsSetupDoes();

  equal(throws(open) instanceof ForbiddenError, true);

  auth.signIn(staff.id);
  equal(open().title, "Users");

  configureAsHooksDoes();

  equal(throws(open) instanceof ForbiddenError, true);

  auth.signOut();
  equal(throws(open) instanceof AuthError, true);

  auth.signIn(owner.id);
  equal(open().title, "Users");

  auth.signOut();
  auth.configure();
});
