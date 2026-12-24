import { ForbiddenError, equal, test, throws } from "@elements/app";
import { sample, sampleEmail } from "./sample";
import { findUser, findUserByEmail, listRoles, requireRoles, setRoles, signIn, signOut } from "./services";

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

test("sample", () => {
  test("with no options it adds an owner, three staff and six customers, and no role", () => {
    const rolesBefore = listRoles();
    const people = sample();

    equal(people.created, 10);
    equal(people.staff.length, 3);
    equal(people.customers.length, 6);
    equal(people.all.map((user) => user.id), [people.owner, ...people.staff, ...people.customers].map((user) => user.id));
    equal(new Set(people.all.map((user) => user.email)).size, 10);
    equal(people.all.every((user) => user.email.endsWith("@example.test")), true);
    equal(people.all.every((user) => user.roles.length === 0), true);
    equal(people.all.every((user) => findUser(user.id)?.email === user.email), true);
    equal(listRoles(), rolesBefore);
  });

  test("the owner and the staff hold the roles the app names, and a customer holds none", () => {
    const people = sample({ ownerRoles: [EMPLOYEE, ADMIN], staffRoles: [EMPLOYEE], staff: 2, customers: 2 });

    equal(people.owner.roles, [ADMIN, EMPLOYEE]);
    equal(people.staff.map((user) => user.roles), [[EMPLOYEE], [EMPLOYEE]]);
    equal(people.customers.map((user) => user.roles), [[], []]);

    signIn(people.owner.id);
    equal(requireRoles([EMPLOYEE, ADMIN]).id, people.owner.id);
    signOut();

    signIn(people.customers[0].id);
    equal(throws(() => requireRoles([EMPLOYEE])) instanceof ForbiddenError, true);
    signOut();
  });

  test("a second call adds nobody, returns the same users and keeps a role changed since", () => {
    const first = sample({ ownerRoles: [ADMIN] });

    setRoles(first.staff[0].id, [FINANCE]);

    const second = sample({ ownerRoles: [ADMIN] });

    equal(second.created, 0);
    equal(second.all.map((user) => user.id), first.all.map((user) => user.id));
    equal(second.staff[0].roles, [FINANCE]);
  });

  test("a call that asks for more people adds only the new ones", () => {
    const first = sample({ staff: 1, customers: 2 });
    const second = sample({ staff: 2, customers: 4 });

    equal(first.created, 4);
    equal(second.created, 3);
    equal(second.customers.slice(0, 2).map((user) => user.id), first.customers.map((user) => user.id));
  });

  test("the same options give the same people", () => {
    const people = sample({ staff: 1, customers: 1 });

    equal(people.all.map((user) => user.name), ["Rowan Castellan", "Jonas Whitlock", "Odalys Ferreira"]);
    equal(people.owner.email, "rowan.castellan@example.test");
    equal(people.owner.email, sampleEmail("Rowan Castellan"));
  });

  test("a count is a whole number from 0 to the length of the list of names", () => {
    const most = sample({ staff: 99, customers: 99 });

    equal(most.staff.length, 8);
    equal(most.customers.length, 20);
    equal(new Set(most.all.map((user) => user.email)).size, 29);

    const none = sample({ staff: -1, customers: 0.9 });

    equal(none.staff.length, 0);
    equal(none.customers.length, 0);
    equal(none.all.length, 1);
  });

  test("it refuses on a deploy machine and adds nobody", () => {
    process.env.ELEMENTS_DEPLOY_MACHINE = "1";

    let refusal: unknown = null;

    try {
      sample();
    } catch (error) {
      refusal = (error as Error).constructor;
    } finally {
      delete process.env.ELEMENTS_DEPLOY_MACHINE;
    }

    equal(refusal, ForbiddenError);
    equal(findUserByEmail(sampleEmail("Rowan Castellan")), undefined);
  });
});
