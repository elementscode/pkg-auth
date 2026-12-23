import { Request, Response, test, equal } from "@elements/app";
import { configure } from "./configure";
import load from "./pages/users";
import { saveRoles } from "./rpc";
import { createUser, findUser } from "./services";

const REFUSED = "refused after a wait";

/** The message of what the call throws, or "" when it throws nothing. */
async function thrown(call: () => unknown): Promise<string> {
  try {
    await call();
  } catch (error) {
    return (error as Error).message;
  }

  return "";
}

/* The tests are nested in one block so they run one after another: they
   share the hooks that configure() sets. */
test("an async authorize hook", () => {
  test("a hook that refuses after a wait refuses the users page and saveRoles, and the roles stay", async () => {
    const user = createUser({ email: "ada.async@example.test", name: "Ada", roles: ["employee"] });

    // A hook that reads the user's roles from the database answers late.
    configure({}, {
      authorize: async () => {
        await Promise.resolve();

        throw new Error(REFUSED);
      },
    });

    equal(await thrown(() => load({} as Request, {} as Response)), REFUSED);
    equal(await thrown(() => saveRoles(user.id, ["employee", "admin"])), REFUSED);
    equal(findUser(user.id)?.roles, ["employee"]);

    configure();
  });
});
