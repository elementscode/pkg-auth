import {
  AuthError,
  ForbiddenError,
  Request,
  Response,
  ValidationError,
  db,
  equal,
  session,
  test,
  throws,
} from "@elements/app";
import { configure } from "./configure";
import { AuthAction, User, roleLabel } from "./models";
import {
  createUser,
  currentUser,
  findUser,
  findUserByEmail,
  findUsersPage,
  hasUsers,
  listRoles,
  listUsers,
  listUsersPage,
  requireRoles,
  requireUser,
  setRoles,
  signIn,
  signOut,
} from "./services";
import { saveRoles } from "./rpc";
import load from "./pages/users";
import { Users } from "./pages/users/template";
import { hashToken, newToken } from "./tokens";

/* An email no other test file uses, so two files never wait on one row. */
function uniqueEmail(name: string): string {
  return `${name}.${crypto.randomUUID().slice(0, 8)}@auth.test`;
}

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

function makeUser(name: string, roles: string[] = []): User {
  return createUser({ email: uniqueEmail(name), name, roles });
}

/** An authorize hook that throws for one action and allows the others. */
function refuse(action: AuthAction): (asked: AuthAction) => boolean {
  return (asked) => {
    if (asked === action) {
      throw new ForbiddenError("refused");
    }

    return true;
  };
}

test("auth", () => {
  test("createUser stores the email lowercased and the roles without repeats, in name order", () => {
    const email = uniqueEmail("Ada").toUpperCase();
    const user = createUser({ email: `  ${email} `, name: " Ada ", roles: [FINANCE, ` ${EMPLOYEE} `, FINANCE, ""] });

    equal(user.email, email.toLowerCase());
    equal(user.name, "Ada");
    equal(user.roles, [EMPLOYEE, FINANCE]);
    equal(findUser(user.id)?.roles, [EMPLOYEE, FINANCE]);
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
    const user = makeUser("grace", [EMPLOYEE]);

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
    const user = makeUser("linus", [EMPLOYEE]);

    equal(setRoles(user.id, [FINANCE, ADMIN]).roles, [ADMIN, FINANCE]);
    equal(findUser(user.id)?.roles, [ADMIN, FINANCE]);
    equal(findUserByEmail(user.email)?.roles, [ADMIN, FINANCE]);
    equal(listUsers().find((each) => each.id === user.id)?.roles, [ADMIN, FINANCE]);
    equal(setRoles(user.id, []).roles, []);

    throws(() => {
      setRoles("00000000-0000-7000-8000-000000000000", [EMPLOYEE]);
    });
  });

  test("setRoles creates a role that does not exist yet, once, and listRoles names every role in name order", () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const zebra = `zebra-${suffix}`;
    const apple = `apple-${suffix}`;
    const first = makeUser("role-first");
    const second = makeUser("role-second", [zebra]);

    equal(listRoles().includes(apple), false);

    setRoles(first.id, [zebra, ` ${apple} `, zebra]);
    setRoles(second.id, [apple]);

    const names = listRoles();

    equal(names.filter((name) => name === zebra).length, 1);
    equal(names.filter((name) => name === apple).length, 1);
    equal(names.indexOf(apple) < names.indexOf(zebra), true);
    equal([...names].sort(), names);

    // A role stays a role after the last user loses it.
    setRoles(first.id, []);

    equal(listRoles().includes(zebra), true);
    equal(findUser(first.id)?.roles, []);
    equal(findUser(second.id)?.roles, [apple]);
  });

  test("the database refuses a repeated role name, a role name with spaces around it, and a role given twice to a user", () => {
    const name = `auditor-${crypto.randomUUID().slice(0, 8)}`;
    const user = makeUser("constraints", [name]);

    throws(() => {
      db.query`insert into auth.roles (name) values (${name})`;
    });

    throws(() => {
      db.query`insert into auth.roles (name) values (${` ${name}-spaced `})`;
    });

    throws(() => {
      db.query`insert into auth.roles (name) values ('')`;
    });

    throws(() => {
      db.query`
        insert into auth.userRoles (userId, roleId)
        select ${user.id}::uuid, id
        from auth.roles
        where name = ${name}
      `;
    });
  });

  test("the database refuses to delete a role a user holds, and removes a user's roles with the user", () => {
    const name = `keeper-${crypto.randomUUID().slice(0, 8)}`;
    const user = makeUser("cascade", [name]);

    throws(() => {
      db.query`delete from auth.roles where name = ${name}`;
    });

    db.query`delete from auth.users where id = ${user.id}`;

    equal(db.query`
      select 1
      from auth.userRoles ur
      join auth.roles r on r.id = ur.roleId
      where r.name = ${name}
    `.empty(), true);

    db.query`delete from auth.roles where name = ${name}`;

    equal(listRoles().includes(name), false);
  });

  test("the database refuses an email that is not lowercased, and a user with no name column value", () => {
    throws(() => {
      db.query`insert into auth.users (email, name) values (${uniqueEmail("UPPER")}, 'Upper')`;
    });

    throws(() => {
      db.query`insert into auth.users (email) values (${uniqueEmail("noname")})`;
    });
  });

  test("auth.countFailure counts a failure, locks at the limit, and starts again after the lock time", () => {
    interface Next {
      nextFailedCount: number;
      locked: boolean;
      minutes: number | null;
    }

    /* `lockedForMinutes` is how long the stored lock still has to run: null for no lock, negative for one that ended. */
    function count(failedCount: number, minutesAgo: number | null, lockedForMinutes: number | null = null): Next {
      return db.query<Next>`
        select
          f.nextFailedCount,
          f.nextLockedUntil is not null as locked,
          round(extract(epoch from f.nextLockedUntil - now()) / 60)::int as minutes
        from auth.countFailure(
          ${failedCount}::int,
          now() - ${minutesAgo}::int * interval '1 minute',
          now() + ${lockedForMinutes}::int * interval '1 minute',
          5,
          15
        ) f
      `.firstOrThrow();
    }

    equal(count(0, 0), { nextFailedCount: 1, locked: false, minutes: null });
    equal(count(3, 1), { nextFailedCount: 4, locked: false, minutes: null });
    equal(count(4, 1), { nextFailedCount: 0, locked: true, minutes: 15 });
    equal(count(4, 16), { nextFailedCount: 1, locked: false, minutes: null });

    // A row that has never failed has no time of a last failure.
    equal(count(0, null), { nextFailedCount: 1, locked: false, minutes: null });

    // A lock that ended is no lock.
    equal(count(0, 16, -1), { nextFailedCount: 1, locked: false, minutes: null });
    equal(count(4, 1, -1), { nextFailedCount: 0, locked: true, minutes: 15 });
  });

  test("auth.countFailure keeps a lock that has not ended, and the count with it", () => {
    interface Next {
      nextFailedCount: number;
      minutes: number | null;
    }

    function countWhileLocked(failedCount: number, minutesAgo: number, lockedForMinutes: number): Next {
      return db.query<Next>`
        select
          f.nextFailedCount,
          round(extract(epoch from f.nextLockedUntil - now()) / 60)::int as minutes
        from auth.countFailure(
          ${failedCount}::int,
          now() - ${minutesAgo}::int * interval '1 minute',
          now() + ${lockedForMinutes}::int * interval '1 minute',
          5,
          15
        ) f
      `.firstOrThrow();
    }

    // The failure after the one that locked: before, it returned a count of one and no lock.
    equal(countWhileLocked(0, 0, 15), { nextFailedCount: 0, minutes: 15 });
    equal(countWhileLocked(0, 10, 5), { nextFailedCount: 0, minutes: 5 });
    equal(countWhileLocked(4, 0, 15), { nextFailedCount: 4, minutes: 15 });

    // A last failure older than the lock time does not end a lock that is still running.
    equal(countWhileLocked(0, 20, 3), { nextFailedCount: 0, minutes: 3 });
  });

  test("setRoles applies to the signed-in user on the next call, with no new sign in", () => {
    const user = makeUser("margaret", [EMPLOYEE]);

    signIn(user.id);
    setRoles(user.id, [EMPLOYEE, FINANCE]);

    equal(session.userId(), user.id);
    equal(currentUser()?.roles, [EMPLOYEE, FINANCE]);
    equal(requireRoles([FINANCE]).id, user.id);
  });

  test("currentUser is undefined with nobody signed in, and requireUser throws 401", () => {
    equal(currentUser(), undefined);

    const err: any = throws(() => requireUser());

    equal(err instanceof AuthError, true);
    equal(err.statusCode, 401);
  });

  test("signIn starts a session for the user id, then calls onSignIn", () => {
    const user = makeUser("ken", [EMPLOYEE]);
    const seen: string[] = [];

    configure({ onSignIn: (signedIn) => seen.push(signedIn.id) });
    signIn(user.id);
    configure();

    equal(session.userId(), user.id);
    equal(currentUser()?.roles, [EMPLOYEE]);
    equal(currentUser()?.id, user.id);
    equal(requireUser().id, user.id);
    equal(seen, [user.id]);
  });

  test("a hook that queries the database is awaited, and its throw refuses the sign in", () => {
    const user = makeUser("leslie");

    configure({
      onSignIn: (signedIn) => {
        db.query`
          update auth.users
          set name = 'seen by the hook'
          where id = ${signedIn.id}
        `;
      },
      authorize: () => {
        if (db.query`select 1 from auth.users where id = ${user.id}`.empty()) {
          throw new ForbiddenError("no");
        }

        throw new ForbiddenError("the authorize hook ran");
      },
    });

    signIn(user.id);

    equal(findUser(user.id)?.name, "seen by the hook");
    equal(throws(() => load({} as Request, {} as Response)).message, "the authorize hook ran");

    configure();
  });

  test("signIn refuses a disabled user and a missing user", () => {
    const user = makeUser("dennis");

    db.query`
      update auth.users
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
      update auth.users
      set disabledAt = now()
      where id = ${user.id}
    `;

    equal(currentUser(), undefined);
    equal(throws(() => requireUser()) instanceof AuthError, true);
  });

  test("requireRoles needs every role named", () => {
    const user = makeUser("edsger", [EMPLOYEE, FINANCE]);

    equal(throws(() => requireRoles([EMPLOYEE])) instanceof AuthError, true);

    signIn(user.id);

    equal(requireRoles([]).id, user.id);
    equal(requireRoles([EMPLOYEE]).id, user.id);
    equal(requireRoles([FINANCE, EMPLOYEE]).id, user.id);

    const err: any = throws(() => requireRoles([EMPLOYEE, ADMIN]));

    equal(err instanceof ForbiddenError, true);
    equal(err.statusCode, 403);
  });

  test("signOut calls onSignOut with the user and ends the session", () => {
    const user = makeUser("tony");
    const seen: string[] = [];

    configure({ onSignOut: (signedOut) => seen.push(signedOut.id) });
    signIn(user.id);
    signOut();
    signOut();
    configure();

    equal(session.isLoggedIn(), false);
    equal(currentUser(), undefined);
    equal(seen, [user.id]);
  });

  test("the users page lists each user with their roles", () => {
    const user = makeUser("frances", [EMPLOYEE, FINANCE]);
    const data = {
      title: "Users",
      users: [user],
      total: 1,
      page: 1,
      pageSize: 50,
      pages: 1,
      search: "",
      withRole: true,
      roles: [ADMIN, EMPLOYEE, FINANCE],
    };
    const page = new Users({ data }).toHtml();

    equal(page.includes(user.email), true);
    equal(page.includes(`>${roleLabel(EMPLOYEE)}<`), true);
    equal(page.includes(`>${roleLabel(FINANCE)}<`), true);
    equal(page.includes(`data-auth-user-edit='${user.id}'`) || page.includes(`data-auth-user-edit="${user.id}"`), true);
    equal(page.includes("1 user with a role."), true);
    equal(page.includes("<html"), false);
  });

  test("the users page links only to other pages of its own list, each a query with no path", () => {
    const user = makeUser("barbara", [EMPLOYEE]);
    const data = {
      title: "Users",
      users: [user],
      total: 120,
      page: 2,
      pageSize: 50,
      pages: 3,
      search: "",
      withRole: true,
      roles: [EMPLOYEE],
    };
    const page = new Users({ data }).toHtml();
    const links = [...page.matchAll(/href='([^']*)'/g)].map((match) => match[1]);

    equal(links.includes("?page=1#auth-users-list"), true);
    equal(links.includes("?page=3#auth-users-list"), true);

    for (const link of links) {
      equal(link.startsWith("?page="), true, `${link} is a query on the page the browser is on`);
    }
  });

  test("the users page refuses without an authorize hook and returns every user with one", () => {
    const user = makeUser("radia");
    const req = {} as Request;

    configure();
    throws(() => load(req, {} as Response));

    signIn(makeUser("caller").id);
    configure({ authorize: () => true });

    const data = load({ query: { show: "all", q: user.email } } as unknown as Request, {} as Response);

    configure();

    equal(data.users.some((each) => each.id === user.id), true);
    equal(data.roles, listRoles());
  });

  test("saveRoles refuses without an authorize hook", () => {
    const user = makeUser("frances", [EMPLOYEE]);

    configure();
    throws(() => saveRoles(user.id, ["owner"]));

    equal(findUser(user.id)?.roles, [EMPLOYEE]);
  });

  test("a hook that refuses AuthAction.ReadUsers refuses the users page and allows saveRoles", () => {
    const user = makeUser("jean", [EMPLOYEE]);

    signIn(makeUser("caller").id);
    configure({ authorize: refuse(AuthAction.ReadUsers) });

    equal(throws(() => load({} as Request, {} as Response)).message, "refused");

    const saved = saveRoles(user.id, [FINANCE]);

    configure();

    equal(saved.roles, [FINANCE]);
  });

  test("a hook that refuses AuthAction.ManageRoles refuses saveRoles and allows the users page", () => {
    const user = makeUser("karen", [EMPLOYEE]);

    signIn(makeUser("caller").id);
    configure({ authorize: refuse(AuthAction.ManageRoles) });

    equal(throws(() => saveRoles(user.id, ["owner"])).message, "refused");

    const data = load({ query: { q: user.email } } as unknown as Request, {} as Response);

    configure();

    equal(findUser(user.id)?.roles, [EMPLOYEE]);
    equal(data.users.some((each) => each.id === user.id), true);
  });

  test("hasUsers is true once a user exists", () => {
    makeUser("john");

    equal(hasUsers(), true);
  });

  test("listUsersPage returns fifty users to a page, oldest first, with the count of every user", () => {
    const before = listUsersPage().total;
    const made: string[] = [];

    for (let i = 0; i < 51; i++) {
      made.push(makeUser(`paged${i}`).id);
    }

    const first = listUsersPage(1);
    const last = listUsersPage(first.pages);

    equal(first.total, before + 51);
    equal(first.pages, Math.ceil((before + 51) / 50));
    equal(first.users.length, 50);
    equal(last.users[last.users.length - 1].id, made[50], "the newest user is the last row of the last page");

    // A page before the first is the first, and a page past the last is the last.
    equal(listUsersPage(0).page, 1);
    equal(listUsersPage(first.pages + 5).page, first.pages);

    // No user is on two pages.
    const ids = new Set<string>();

    for (let page = 1; page <= first.pages; page++) {
      for (const user of listUsersPage(page).users) {
        ids.add(user.id);
      }
    }

    equal(ids.size, first.total);
  });

  test("the users page reads the page named in the query", () => {
    for (let i = 0; i < 51; i++) {
      makeUser(`query${i}`);
    }

    signIn(makeUser("caller").id);
    configure({ authorize: () => true });

    const second = load({ query: { page: "2", show: "all" } } as unknown as Request, {} as Response);

    configure();

    equal(second.page, 2);
    equal(second.users.length > 0, true);
  });

  test("findUsersPage lists users in name order, and keeps those with a role or those a search finds", () => {
    const mark = crypto.randomUUID().slice(0, 8);
    const zed = createUser({ email: uniqueEmail("zed"), name: `${mark} Zed`, roles: [FINANCE] });
    const amy = createUser({ email: uniqueEmail("amy"), name: `${mark} amy` });
    const bob = createUser({ email: uniqueEmail("bob"), name: `${mark} Bob`, roles: [EMPLOYEE] });

    // Name order, whatever the letter case and the order they were added in.
    equal(findUsersPage({ search: mark }).users.map((user) => user.id), [amy.id, bob.id, zed.id]);
    equal(findUsersPage({ search: mark }).total, 3);

    // Only the users who hold a role.
    equal(findUsersPage({ search: mark, withRole: true }).users.map((user) => user.id), [bob.id, zed.id]);
    equal(findUsersPage({ search: mark, withRole: true }).total, 2);

    // A search reads the email as well as the name, in any letter case.
    equal(findUsersPage({ search: amy.email.toUpperCase() }).users.map((user) => user.id), [amy.id]);

    // A percent sign is text to find, not a pattern.
    equal(findUsersPage({ search: `${mark}%` }).total, 0);
  });

  test("the users page lists the users with a role unless the query asks for everyone", () => {
    const mark = crypto.randomUUID().slice(0, 8);
    const staff = createUser({ email: uniqueEmail("staff"), name: `${mark} Staff`, roles: [EMPLOYEE] });
    const customer = createUser({ email: uniqueEmail("customer"), name: `${mark} Customer` });

    signIn(makeUser("caller").id);
    configure({ authorize: () => true });

    const held = load({ query: { q: mark } } as unknown as Request, {} as Response);
    const everyone = load({ query: { q: mark, show: "all" } } as unknown as Request, {} as Response);

    configure();

    equal([held.withRole, held.search, held.total], [true, mark, 1]);
    equal(held.users.map((user) => user.id), [staff.id]);
    equal([everyone.withRole, everyone.total], [false, 2]);
    equal(everyone.users.map((user) => user.id), [customer.id, staff.id]);

    // The links to the other pages keep the search and the choice.
    const page = new Users({ data: { ...everyone, total: 120, page: 2, pages: 3 } }).toHtml();

    equal(page.includes(`?page=3&amp;q=${mark}&amp;show=all#auth-users-list`) ||
      page.includes(`?page=3&q=${mark}&show=all#auth-users-list`), true);
    equal(page.includes(`120 users matching &quot;${mark}&quot;.`) || page.includes(`120 users matching "${mark}".`), true);
  });

  test("saveRoles saves the roles the editor holds and returns the user with them", () => {
    const user = makeUser("grace", [EMPLOYEE]);

    signIn(makeUser("caller").id);
    configure({ authorize: () => true });

    const saved = saveRoles(user.id, [FINANCE, ` ${ADMIN} `, FINANCE]);

    configure();

    equal(saved.id, user.id);
    equal(saved.roles, [ADMIN, FINANCE]);
    equal(findUser(user.id)?.roles, [ADMIN, FINANCE]);
  });

  test("saveRoles refuses the change that removes the last admin's own right to manage roles", () => {
    const role = `admin-${crypto.randomUUID().slice(0, 8)}`;
    const admin = makeUser("lastadmin", [role, EMPLOYEE]);
    const other = makeUser("other", [EMPLOYEE]);

    // The app allows the action to the one signed-in person, when they hold the role.
    signIn(admin.id);
    configure({ authorize: () => findUser(admin.id)?.roles.includes(role) === true });

    const error = throws(() => saveRoles(admin.id, [EMPLOYEE]));

    equal(error instanceof ValidationError, true);
    equal(error.message, "This change would leave you unable to manage roles, so it was not saved.");
    equal(findUser(admin.id)?.roles, [EMPLOYEE, role].sort(), "the write was undone");

    // The admin still changes anyone else, and their own other roles.
    equal(saveRoles(other.id, [FINANCE]).roles, [FINANCE]);
    equal(saveRoles(admin.id, [role]).roles, [role]);

    configure();
  });

  test("one admin removes another, and whoever made the change is left able to manage roles", () => {
    const role = `admin-${crypto.randomUUID().slice(0, 8)}`;
    const first = makeUser("firstadmin", [role]);
    const second = makeUser("secondadmin", [role]);
    const holders = () => [first, second].filter((user) => findUser(user.id)?.roles.includes(role) === true);

    // The first admin is signed in. The app allows the action to whoever holds the role.
    signIn(first.id);
    configure({ authorize: () => findUser(first.id)?.roles.includes(role) === true });

    // Another admin's role is removed by any admin, and the one who removed it still holds theirs.
    equal(saveRoles(second.id, []).roles, []);
    equal(holders().map((user) => user.id), [first.id]);

    // The one admin left cannot be removed: only they could do it, and it is refused.
    equal(throws(() => saveRoles(first.id, [])) instanceof ValidationError, true);
    equal(holders().map((user) => user.id), [first.id], "somebody can always manage roles");

    configure();
  });

  test("roleLabel writes a role's name with a capital and spaces", () => {
    equal(roleLabel("finance"), "Finance");
    equal(roleLabel("account-manager"), "Account manager");
    equal(roleLabel("read_only"), "Read only");
  });

  test("newToken is different each time, and hashToken is the SHA-256 of the token in hex", () => {
    equal(newToken() === newToken(), false);
    equal(newToken().length, 43);
    equal(hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
