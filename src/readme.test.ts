import { ForbiddenError, equal, session, test, throws } from "@elements/app";
import * as auth from "./index";

/*
 * The README's example of the onSignIn and onSignOut hooks, which no
 * reference app passes yet. The configure call below is the call the README
 * prints, so the build type checks it, and the test runs it.
 */

const config = {
  auth: {
    path: "/b",
    signInPath: "/account/sign-in",
    afterSignIn: "/b",
  },
};

function configureAsTheReadmeDoes(): void {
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
}

test("the readme's onSignIn and onSignOut hooks", () => {
  const tag = crypto.randomUUID().slice(0, 8);
  const staff = auth.createUser({ email: `staff.${tag}@readme.test`, name: "Staff", roles: ["staff"] });
  const client = auth.createUser({ email: `client.${tag}@readme.test`, name: "Client", roles: ["client"] });

  configureAsTheReadmeDoes();

  const refused = throws(() => auth.signIn(client.id));

  equal(refused instanceof ForbiddenError, true);

  auth.signIn(staff.id);
  equal(session.userId(), staff.id);

  auth.signOut();
  auth.configure();

  equal(session.isLoggedIn(), false);
});
