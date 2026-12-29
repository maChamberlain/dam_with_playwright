package com.example.dam;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Someone who can sign in, or an agent, as the API exposes them. HasKey is only there for agents, and false for
 * one whose key was cancelled.
 */
record Account(String id, String name, Role role, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean hasKey) {
}
