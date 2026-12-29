package com.example.dam;

/**
 * An account that gave the right password. The stamp changes with the password, which ends every session that
 * began with the old one.
 */
record SignedIn(Account account, String stamp) {
}
