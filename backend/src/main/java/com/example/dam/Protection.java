package com.example.dam;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Whether something is to be protected. */
record Protection(@JsonProperty("protected") Boolean on) {

	boolean wanted() {
		if (on == null) {
			throw DamException.invalid("Say whether it is protected: true or false");
		}
		return on;
	}
}
