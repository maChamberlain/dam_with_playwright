package com.example.dam;

import java.util.Locale;

/** A text document that belongs to a file, without its text. The size is in bytes. */
record Attachment(String name, String type, long size) {

	/** Told from the ending of the name. Anything unknown is plain text, so it is never shown as a page. */
	static String typeOf(String name) {
		return switch (name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
			case "md", "markdown" -> "text/markdown";
			case "json" -> "application/json";
			case "yaml", "yml" -> "application/yaml";
			default -> "text/plain";
		};
	}
}
