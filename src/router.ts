import { Router } from "@elements/app";
import users from "./pages/users";

/**
 * Identity's pages. The app mounts it under the path it passed to configure:
 *
 *   app.route("/account/users", identityRouter);
 *
 * @server
 */
export const router: Router = new Router();

router.route("/users", users);
