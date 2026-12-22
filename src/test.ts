import { AuthError, ForbiddenError, Request, db, equal, session, test, throws } from "@elements/app";
import { configure } from "./configure";
import { IdentityAction, User } from "./models";
import {
  createUser,
  currentUser,
  findUser,
  findUserByEmail,
  listUsers,
  requireRoles,
  requireUser,
  setRoles,
  signIn,
  signOut,
} from "./services";
import { usersPage } from "./pages";
import { saveRoles } from "./rpc";
import UsersPage from "./pages/users/template";
import { UsersView } from "./templates/users-view";
import { UserMenu } from "./templates/user-menu";

/* An email no other test file uses, so two files never wait on one row. */
function uniqueEmail(name: string): string {
  return `${name}.${crypto.randomUUID().slice(0, 8)}@identity.test`;
}

function makeUser(name: string, roles: string[] = []): User {
  return createUser({ email: uniqueEmail(name), name, roles });
}

/** An authorize hook that throws for one action and allows the others. */
function refuse(action: IdentityAction): (asked: IdentityAction) => void {
  return (asked) => {
    if (asked === action) {
      throw new ForbiddenError("refused");
    }
  };
}

test("identity", () => {
  test("createUser stores the email lowercased and the roles without repeats", () => {
    const email = uniqueEmail("Ada").toUpperCase();
    const user = createUser({ email: `  ${email} `, name: " Ada ", roles: ["employee", " finance ", "employee", ""] });

    equal(user.email, email.toLowerCase());
    equal(user.name, "Ada");
    equal(user.roles, ["employee", "finance"]);
    equal(user.disabledAt, null);
  });

  test("createUser refuses an email that is already a user, in any letter case", () => {
    const user = makeUser("ada");

    throws(() => {
      createUser({ email: user.email.toUpperCase(), name: "Second" });
    });
  });

  test("createUser refuses a value that is not an email address", () => {
    throws(() => {
      createUser({ email: "not an email", name: "Nobody" });
    });
  });

  test("findUser and findUserByEmail return the user, or undefined", () => {
    const user = makeUser("grace", ["employee"]);

    equal(findUser(user.id)?.email, user.email);
    equal(findUserByEmail(user.email.toUpperCase())?.id, user.id);
    equal(findUser("00000000-0000-7000-8000-000000000000"), undefined);
    equal(findUserByEmail(uniqueEmail("missing")), undefined);
  });

  test("listUsers includes each created user, oldest first", () => {
    const first = makeUser("first");
    const second = makeUser("second");
    const ids = listUsers().map((user) => user.id);

    equal(ids.includes(first.id), true);
    equal(ids.indexOf(first.id) < ids.indexOf(second.id), true);
  });

  test("setRoles replaces the roles of a user", () => {
    const user = makeUser("linus", ["employee"]);

    equal(setRoles(user.id, ["finance", "admin"]).roles, ["finance", "admin"]);
    equal(findUser(user.id)?.roles, ["finance", "admin"]);

    throws(() => {
      setRoles("00000000-0000-7000-8000-000000000000", ["employee"]);
    });
  });

  test("setRoles gives the current session the new roles when the user is signed in", () => {
    const user = makeUser("margaret", ["employee"]);

    signIn(user.id);
    setRoles(user.id, ["employee", "finance"]);

    equal(session.get("userId"), user.id);
    equal(session.get("roles"), ["employee", "finance"]);
    equal(requireRoles(["finance"]).id, user.id);
  });

  test("currentUser is undefined with nobody signed in, and requireUser throws 401", () => {
    equal(currentUser(), undefined);

    const err: any = throws(() => requireUser());

    equal(err instanceof AuthError, true);
    equal(err.statusCode, 401);
  });

  test("signIn starts a session with the user id and roles, then calls onSignIn", () => {
    const user = makeUser("ken", ["employee"]);
    const seen: string[] = [];

    configure({}, { onSignIn: (signedIn) => seen.push(signedIn.id) });
    signIn(user.id);
    configure();

    equal(session.get("userId"), user.id);
    equal(session.get("roles"), ["employee"]);
    equal(currentUser()?.id, user.id);
    equal(requireUser().id, user.id);
    equal(seen, [user.id]);
  });

  test("a hook that queries the database is awaited, and its throw refuses the sign in", () => {
    const user = makeUser("leslie");

    configure({}, {
      onSignIn: (signedIn) => {
        db.query`
          update identity.users
          set name = 'seen by the hook'
          where id = ${signedIn.id}
        `;
      },
      authorize: () => {
        if (db.query`select 1 from identity.users where id = ${user.id}`.empty()) {
          throw new ForbiddenError("no");
        }

        throw new ForbiddenError("the authorize hook ran");
      },
    });

    signIn(user.id);

    equal(findUser(user.id)?.name, "seen by the hook");
    equal(throws(() => usersPage({} as Request)).message, "the authorize hook ran");

    configure();
  });

  test("signIn refuses a disabled user and a missing user", () => {
    const user = makeUser("dennis");

    db.query`
      update identity.users
      set disabledAt = now()
      where id = ${user.id}
    `;

    equal(throws(() => signIn(user.id)) instanceof AuthError, true);
    equal(throws(() => signIn("00000000-0000-7000-8000-000000000000")) instanceof AuthError, true);
    equal(session.isLoggedIn(), false);
  });

  test("a user disabled after signing in is no longer the current user", () => {
    const user = makeUser("barbara");

    signIn(user.id);

    db.query`
      update identity.users
      set disabledAt = now()
      where id = ${user.id}
    `;

    equal(currentUser(), undefined);
    equal(throws(() => requireUser()) instanceof AuthError, true);
  });

  test("requireRoles needs every role named", () => {
    const user = makeUser("edsger", ["employee", "finance"]);

    equal(throws(() => requireRoles(["employee"])) instanceof AuthError, true);

    signIn(user.id);

    equal(requireRoles([]).id, user.id);
    equal(requireRoles(["employee"]).id, user.id);
    equal(requireRoles(["finance", "employee"]).id, user.id);

    const err: any = throws(() => requireRoles(["employee", "admin"]));

    equal(err instanceof ForbiddenError, true);
    equal(err.statusCode, 403);
  });

  test("signOut calls onSignOut with the user and ends the session", () => {
    const user = makeUser("tony");
    const seen: string[] = [];

    configure({}, { onSignOut: (signedOut) => seen.push(signedOut.id) });
    signIn(user.id);
    signOut();
    signOut();
    configure();

    equal(session.isLoggedIn(), false);
    equal(currentUser(), undefined);
    equal(seen, [user.id]);
  });

  test("the users page lists each user with their roles", () => {
    const user = makeUser("frances", ["employee", "finance"]);
    const page = new UsersPage({ users: [user] }).toHtml();
    const view = new UsersView({ users: [user] }).toHtml();

    equal(page.includes(user.email), true);
    equal(page.includes("employee, finance"), true);
    equal(view.includes(user.email), true);
    equal(view.includes("<html"), false);
  });

  test("usersPage refuses without an authorize hook and returns every user with one", () => {
    const user = makeUser("radia");
    const req = {} as Request;

    configure();
    throws(() => usersPage(req));

    configure({}, { authorize: () => {} });

    const data = usersPage(req);

    configure();

    equal(data.users.some((each) => each.id === user.id), true);
  });

  test("saveRoles refuses without an authorize hook", () => {
    const user = makeUser("frances", ["employee"]);

    configure();
    throws(() => saveRoles(user.id, ["owner"]));

    equal(findUser(user.id)?.roles, ["employee"]);
  });

  test("a hook that refuses IdentityAction.ReadUsers refuses usersPage and allows saveRoles", () => {
    const user = makeUser("jean", ["employee"]);

    configure({}, { authorize: refuse(IdentityAction.ReadUsers) });

    equal(throws(() => usersPage({} as Request)).message, "refused");

    const saved = saveRoles(user.id, ["finance"]);

    configure();

    equal(saved.roles, ["finance"]);
  });

  test("a hook that refuses IdentityAction.ManageRoles refuses saveRoles and allows usersPage", () => {
    const user = makeUser("karen", ["employee"]);

    configure({}, { authorize: refuse(IdentityAction.ManageRoles) });

    equal(throws(() => saveRoles(user.id, ["owner"])).message, "refused");

    const data = usersPage({} as Request);

    configure();

    equal(findUser(user.id)?.roles, ["employee"]);
    equal(data.users.some((each) => each.id === user.id), true);
  });

  test("the user menu shows the name of the user", () => {
    const user = makeUser("john");
    const menu = new UserMenu({ user }).toHtml();

    equal(menu.includes("john"), true);
    equal(menu.includes("Sign out"), true);
  });
});
