import { createHash, randomBytes } from "#crypto";

/*
 * Tokens for links and addresses that prove something about a person: a
 * password reset link, the address of a code page. The packages that prove
 * who a person is share these two functions, so a token has one form and
 * one hash.
 */

/**
 * A new random token, 32 bytes as URL-safe text.
 *
 * @server
 */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * The SHA-256 of a token, in hex, which is what a database keeps in place
 * of the token. A token is 256 random bits, so a plain hash is enough.
 *
 * @server
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
