package com.example.dam;

import com.fasterxml.jackson.annotation.JsonProperty;

/** What someone may do with a file, or with a folder and everything in it. */
enum Permission {
	/** Everything else is only possible together with this. */
	@JsonProperty("view")
	VIEW,
	@JsonProperty("edit")
	EDIT,
	/** Change what is attached, such as the rules that agents follow. */
	@JsonProperty("attach")
	ATTACH,
	@JsonProperty("protect")
	PROTECT,
	/** From the trash, for good. */
	@JsonProperty("delete")
	DELETE
}
