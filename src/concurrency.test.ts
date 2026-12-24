/** @test tx=false */

import { db, equal, test } from "@elements/app";
import { User } from "./models";
import { createUser, listRoles } from "./services";

/*
 * This test commits for real, because users added at the same moment are
 * separate requests on separate database connections. Inside a test's own
 * transaction there is one connection and nothing runs in parallel. Every
 * row it commits is a user at authrace.test or a role whose name starts
 * with "race-", and the test deletes them.
 */

const RACERS = 8;

/* Enough new roles that the statements writing them overlap. */
const ROLES = Array.from({ length: 300 }, (unused, at) => `race-${String(at).padStart(3, "0")}`);

function purge(): void {
  db.query`
    delete from auth.users
    where email like '%@authrace.test'
  `;

  db.query`
    delete from auth.roles
    where name like 'race-%'
  `;
}

/* What one racer did: the user it added, or the error it threw. */
interface Outcome {
  user?: User;
  error?: Error;
}

async function outcomeOf(racer: () => User | Promise<User>): Promise<Outcome> {
  try {
    return { user: await racer() };
  } catch (error) {
    return { error: error as Error };
  }
}

test("users added at the same moment", () => {
  test("with the same new roles in opposite orders, every user is added with every role", async () => {
    purge();

    const forward = ROLES;
    const backward = [...ROLES].reverse();

    try {
      // Each call writes every role in one database transaction. Written in
      // the order given, a call that holds the first role and a call that
      // holds the last each wait for the other, and Postgres stops one of
      // them with "deadlock detected".
      const outcomes = await Promise.all(Array.from({ length: RACERS }, (unused, at) => {
        return outcomeOf(async () => createUser({
          email: `racer.${at}@authrace.test`,
          name: `Racer ${at}`,
          roles: at % 2 === 0 ? forward : backward,
        }));
      }));

      equal(outcomes.filter((outcome) => outcome.error).map((outcome) => String(outcome.error)), []);
      equal(outcomes.filter((outcome) => outcome.user?.roles.length === ROLES.length).length, RACERS);
      equal(listRoles().filter((name) => name.startsWith("race-")), ROLES);
    } finally {
      purge();
    }
  });
});
