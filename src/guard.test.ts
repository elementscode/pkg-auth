import { AuthError, equal, session, test, throws } from "@elements/app";
import { configure, guardSignIn } from "./configure";
import { User } from "./models";
import { createUser, currentUser, signIn } from "./services";

/*
 * A guard stays for the life of the process, as the guard of a package
 * does, so this file adds its guards once and each test says what they
 * answer. Each refuses only a user a test of this file names.
 */
let refusedId = "";
let lateId = "";
let answer: unknown = true;
let asked: string[] = [];

function firstGuard(user: User): boolean {
  asked.push(`first ${user.id}`);

  return user.id !== refusedId;
}

async function secondGuard(user: User): Promise<boolean> {
  await Promise.resolve();

  asked.push(`second ${user.id}`);

  return user.id === lateId ? (answer as boolean) : true;
}

guardSignIn(firstGuard);
guardSignIn(secondGuard);
guardSignIn(firstGuard);

function makeUser(name: string): User {
  return createUser({ email: `${name}.${crypto.randomUUID().slice(0, 8)}@guard.test`, name });
}

/* The tests are nested in one block so they run one after another: they share the guards' answers. */
test("guardSignIn", () => {
  test("a user every guard allows is signed in, each guard is asked once, and a guard added twice is one guard", () => {
    const user = makeUser("allowed");

    refusedId = "";
    asked = [];

    equal(signIn(user.id).id, user.id);
    equal(currentUser()?.id, user.id);
    equal(asked, [`first ${user.id}`, `second ${user.id}`]);
  });

  test("a user one guard refuses is not signed in: no session starts and onSignIn is not called", () => {
    const user = makeUser("refused");
    const other = makeUser("other");
    const seen: string[] = [];

    refusedId = user.id;

    configure({ onSignIn: (signedIn) => seen.push(signedIn.id) });

    const error = throws(() => signIn(user.id));

    equal(error instanceof AuthError, true);
    equal((error as AuthError).statusCode, 401);
    equal(session.isLoggedIn(), false);
    equal(currentUser(), undefined);
    equal(seen, []);

    // The guard refuses that user and no other.
    equal(signIn(other.id).id, other.id);
    equal(seen, [other.id]);

    configure();
    refusedId = "";
  });

  test("only true allows: a guard that answers nothing, false or 1 after a wait refuses", () => {
    const user = makeUser("late");

    refusedId = "";
    lateId = user.id;

    for (const value of [undefined, false, 1, "yes"]) {
      answer = value;

      equal(throws(() => signIn(user.id)) instanceof AuthError, true, String(value));
      equal(session.isLoggedIn(), false, String(value));
    }

    answer = true;
  });

  test("configure() removes no guard", () => {
    const user = makeUser("kept");

    refusedId = user.id;

    configure();
    configure({ authorize: () => true });

    equal(throws(() => signIn(user.id)) instanceof AuthError, true);
    equal(session.isLoggedIn(), false);

    configure();
    refusedId = "";
  });

  test("a user who was signed in is not signed out by a later refusal, and a refused sign in leaves that session as it was", () => {
    const first = makeUser("first");
    const second = makeUser("second");

    refusedId = "";
    signIn(first.id);

    refusedId = second.id;

    equal(throws(() => signIn(second.id)) instanceof AuthError, true);
    equal(currentUser()?.id, first.id);

    refusedId = "";
  });
});
