package com.example.dam;

import com.fasterxml.jackson.annotation.JsonInclude;

/** An attachment that counts for a file, and the path of the folder or file it is on. */
record Applying(String from, String kind, String name, String type, long size,
		@JsonInclude(JsonInclude.Include.NON_NULL) String text) {
}
