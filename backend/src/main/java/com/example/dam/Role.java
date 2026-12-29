package com.example.dam;

import com.fasterxml.jackson.annotation.JsonProperty;

/** An owner manages the accounts. An agent is a program, with a key instead of a password. */
enum Role {
	@JsonProperty("owner")
	OWNER,
	@JsonProperty("user")
	USER,
	@JsonProperty("agent")
	AGENT
}
