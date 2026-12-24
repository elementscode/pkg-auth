import { ValidationError, db, equal, test, throws } from "@elements/app";
import { isEmail, normalizeEmail } from "./models";
import { createUser } from "./services";

/* Texts that name more than one mailbox, or carry more than an address. */
const NOT_ONE_MAILBOX: Record<string, string> = {
  "two addresses with a comma and a space": "a@x.test, b@evil.test",
  "two addresses with a comma": "a@x.test,b@evil.test",
  "a comma before the @": "a,b@evil.test",
  "two addresses with a semicolon": "a@x.test;b@evil.test",
  "a line break and a header": "a@x.test\nBcc: b@evil.test",
  "a carriage return and a header": "a@x.test\r\nBcc: b@evil.test",
  "a line break inside the address": "a\n@x.test",
  "angle brackets": "<a@x.test>",
  "a display name": "Ada <a@x.test>",
  "a quoted name": "\"a@x.test\"@evil.test",
  "a group": "team:a@x.test",
  "a comment": "a(b)@x.test",
  "a tab": "a\t@x.test",
  "a null character": "a\u0000@x.test",
  "a delete character": "a\u007f@x.test",
  "more than 254 characters": `${"a".repeat(245)}@x.test.io`,
};

function userCount(): number {
  return db.query<{ n: number }>`
    select count(*)::int as n
    from auth.users
  `.firstOrThrow().n;
}

test("an email address is one mailbox", () => {
  test("isEmail is true for one address of at most 254 characters", () => {
    equal(isEmail("ada@example.test"), true);
    equal(isEmail("ada.lovelace+notes@mail.example.test"), true);
    equal(isEmail(`${"a".repeat(244)}@x.test.io`), true, "254 characters");
  });

  test("isEmail is false for each text that is not one mailbox", () => {
    for (const name of Object.keys(NOT_ONE_MAILBOX)) {
      equal(isEmail(NOT_ONE_MAILBOX[name]), false, name);
      equal(isEmail(normalizeEmail(NOT_ONE_MAILBOX[name])), false, `${name}, trimmed and lowercased`);
    }
  });

  test("isEmail is false for a domain with an empty name, a missing part, and text that is not an address", () => {
    for (const text of ["a@x..test", "a@.x.test", "a@x.test.", "a@x", "@x.test", "a@", "a.b.test", "", "a@@x.test"]) {
      equal(isEmail(text), false, text);
    }
  });

  test("isEmail is false for seven texts the rule of email() allows, because a user's email is the address alone", () => {
    const allowedByEmail = [
      "Ada <a@x.test>",
      "a@x.test b@evil.test",
      "a@x.test\u0000",
      "a@@x.test",
      "@x.test",
      "a@",
      "a(b@evil.test)@x.test",
    ];

    for (const text of allowedByEmail) {
      equal(isEmail(text), false, JSON.stringify(text));
      equal(throws(() => createUser({ email: text, name: "Nobody" })) instanceof ValidationError, true, JSON.stringify(text));
    }
  });

  test("isEmail answers for 200,000 characters at once, whatever they are", () => {
    const hostile = [
      "a@" + ".".repeat(200000) + "@",
      "a".repeat(200000),
      "a@" + "b".repeat(200000),
      "a@" + "b.".repeat(100000),
    ];

    const started = Date.now();

    for (const text of hostile) {
      equal(isEmail(text), false);
      equal(isEmail(normalizeEmail(text)), false);
    }

    equal(Date.now() - started < 1000, true, "eight checks of 200,000 characters take under a second");
  });

  test("createUser refuses 200,000 characters at once", () => {
    const started = Date.now();

    equal(throws(() => createUser({ email: "a@" + ".".repeat(200000) + "@", name: "Nobody" })) instanceof ValidationError, true);
    equal(Date.now() - started < 1000, true);
  });

  test("createUser refuses each text that is not one mailbox, and stores no user", () => {
    const before = userCount();

    for (const name of Object.keys(NOT_ONE_MAILBOX)) {
      const error = throws(() => createUser({ email: NOT_ONE_MAILBOX[name], name: "Nobody" }));

      equal(error instanceof ValidationError, true, name);
    }

    equal(userCount(), before);
  });
});
