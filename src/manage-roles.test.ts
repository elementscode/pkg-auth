/** @test tx=false */

import { ForbiddenError, db, equal, test } from "@elements/app";
import { configure } from "./configure";
import { User } from "./models";
import { saveRoles } from "./rpc";
import { createUser, findUser, signIn, signOut } from "./services";

/*
 * This test commits for real, because two people who save roles at the
 * same moment are separate requests on separate database connections.
 * Inside a test's own transaction there is one connection and nothing runs
 * in parallel. Every row it commits is a user at authduel.test or the role
 * "duel-manager", and the test deletes them.
 */

const ROLE = "duel-manager";

function purge(): void {
  db.query`
    delete from auth.users
    where email like '%@authduel.test'
  `;

  db.query`
    delete from auth.roles
    where name = ${ROLE}
  `;
}

/* What one call did: the user it saved, or the error it threw. */
interface Outcome {
  user?: User;
  error?: Error;
}

async function outcomeOf(call: () => User | Promise<User>): Promise<Outcome> {
  try {
    return { user: await call() };
  } catch (error) {
    return { error: error as Error };
  }
}

/* The id of the database connection the caller's transaction is on. */
function connectionId(): number {
  return db.query<{ pid: number }>`select pg_backend_pid() as pid`.firstOrThrow().pid;
}

test("two people who can manage roles each remove the other's role at the same moment", () => {
  test("one change is saved, the other is refused, and one person can still manage roles", async () => {
    purge();

    const first = createUser({ email: "manager.1@authduel.test", name: "First", roles: [ROLE] });
    const second = createUser({ email: "manager.2@authduel.test", name: "Second", roles: [ROLE] });
    const holders = () => [first, second].filter((user) => findUser(user.id)?.roles.includes(ROLE) === true);

    // Which person each connection is acting for. A test has one session,
    // so the hook tells the two callers apart by their connections, where an
    // app's hook reads the session.
    const callers = new Map<number, string>();

    signIn(first.id);

    configure({
      authorize: () => {
        const caller = callers.get(connectionId());

        // The wait makes the two calls overlap: each has asked, and written,
        // before the other's transaction ends.
        db.query`select pg_sleep(0.2)`;

        return caller !== undefined && findUser(caller)?.roles.includes(ROLE) === true;
      },
    });

    const remove = (caller: User, other: User) => outcomeOf(async () => db.tx(() => {
      callers.set(connectionId(), caller.id);

      return saveRoles(other.id, []);
    }));

    try {
      const outcomes = await Promise.all([remove(first, second), remove(second, first)]);

      equal(outcomes.filter((outcome) => outcome.user).length, 1, "one change was saved");
      equal(outcomes.filter((outcome) => outcome.error instanceof ForbiddenError).length, 1, "the other was refused");
      equal(holders().length, 1, "one person can still manage roles");
    } finally {
      configure();
      signOut();
      purge();
    }
  });
});
