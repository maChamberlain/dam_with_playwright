package com.example.dam;

import com.fasterxml.jackson.annotation.JsonProperty;

/** An owner manages the accounts. */
enum Role {
	@JsonProperty("owner")
	OWNER,
	@JsonProperty("user")
	USER
}
