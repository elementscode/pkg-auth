import { ForbiddenError, db, isDeployMachine } from "@elements/app";
import { User, normalizeRoles } from "./models";
import { createUser, findUserByEmail } from "./services";

/*
 * Sample people for a new app: an owner, a few staff and a few customers,
 * so the sample of another package has user ids to take and a person has
 * someone to sign in as. Every user is written by createUser. Nothing here
 * reads a clock or Math.random(): the same options give the same people.
 *
 * auth holds no password. An app that signs people in with a password
 * passes the ids to the sample of the package that holds passwords.
 */

/** What `sample` takes. */
export interface SampleOptions {
  /** How many staff, 3 when left out and at most 8. */
  staff?: number;

  /** How many customers, 6 when left out and at most 20. */
  customers?: number;

  /**
   * The roles of the owner: the names the app's own checks ask for of the
   * person who may do everything. Left out, the owner holds no role and no
   * role is created.
   */
  ownerRoles?: string[];

  /** The roles of each of the staff. Left out, they hold no role. */
  staffRoles?: string[];
}

/** The people `sample` made, or found when they were made before. */
export interface SamplePeople {
  owner: User;
  staff: User[];

  /** Users who hold no role. */
  customers: User[];

  /** The owner, then the staff, then the customers. */
  all: User[];

  /** How many users this call added. 0 when every one was there already. */
  created: number;
}

/* Every name is invented. The address of each is at example.test, a domain
   no mail is delivered to. */
const OWNER = "Rowan Castellan";

const STAFF = [
  "Jonas Whitlock",
  "Mirela Varga",
  "Desmond Achebe",
  "Saoirse Brennan",
  "Tobias Engel",
  "Yuki Tanabe",
  "Leandro Paiva",
  "Hanne Dalgaard",
];

const CUSTOMERS = [
  "Odalys Ferreira",
  "Caspian Northrup",
  "Beatrix Holloway",
  "Emeka Obuya",
  "Linnea Strand",
  "Rafael Montoya",
  "Greta Aldous",
  "Kwame Adjei",
  "Solveig Marsh",
  "Dmitri Vasko",
  "Anneke Dewit",
  "Marlowe Finch",
  "Zainab Qureshi",
  "Ellis Thackeray",
  "Paloma Rios",
  "Hiroshi Kagawa",
  "Ottilie Graham",
  "Cormac Doyle",
  "Nadia Petrovic",
  "Wendell Okoro",
];

/** The address of a sample person: "Rowan Castellan" is at rowan.castellan@example.test. */
export function sampleEmail(name: string): string {
  return `${name.toLowerCase().replace(/ /g, ".")}@example.test`;
}

/* How many of a list to take: a whole number from 0 to the length of the list. */
function countOf(asked: number | undefined, preset: number, most: number): number {
  return Math.min(most, Math.max(0, Math.floor(asked ?? preset)));
}

/**
 * Adds sample people to a development app and returns them: one owner,
 * `staff` staff and `customers` customers, each a user with an invented
 * name and an address at example.test. The owner holds `ownerRoles` and
 * each of the staff holds `staffRoles`. A customer holds no role. With no
 * roles passed, no role is created.
 *
 * A person is found by their email, so a second call adds nobody and
 * returns the same users, and a user whose roles were changed since keeps
 * them. All of it is one transaction. On a deploy machine it throws a
 * ForbiddenError. Nothing calls it by itself.
 *
 * @server
 */
export function sample(options: SampleOptions = {}): SamplePeople {
  if (isDeployMachine()) {
    throw new ForbiddenError();
  }

  const ownerRoles = normalizeRoles(options.ownerRoles ?? []);
  const staffRoles = normalizeRoles(options.staffRoles ?? []);
  const staffNames = STAFF.slice(0, countOf(options.staff, 3, STAFF.length));
  const customerNames = CUSTOMERS.slice(0, countOf(options.customers, 6, CUSTOMERS.length));

  let created = 0;

  const person = (name: string, roles: string[]): User => {
    const email = sampleEmail(name);
    const found = findUserByEmail(email);

    if (found) {
      return found;
    }

    created += 1;

    return createUser({ email, name, roles });
  };

  return db.tx(() => {
    const owner = person(OWNER, ownerRoles);
    const staff = staffNames.map((name) => person(name, staffRoles));
    const customers = customerNames.map((name) => person(name, []));

    return { owner, staff, customers, all: [owner, ...staff, ...customers], created };
  });
}
