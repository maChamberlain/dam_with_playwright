package com.example.dam;

/** Someone who can sign in, as the API exposes them. */
record Account(String id, String name, Role role) {
}
