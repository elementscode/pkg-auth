import { Router } from "@elements/app";
import users from "./pages/users";

/**
 * Identity's pages. The app mounts the router at `<path>/users/*`, where
 * `path` is the option it passed to configure. A router that is mounted
 * answers every address under its mount, so this mount comes before a wider
 * one such as the password package's:
 *
 *   app.route("/account/users/*", identityRouter);
 *   app.route("/account/*", passwordRouter);
 *
 * @server
 */
export const router: Router = new Router();

router.route("/", users);
