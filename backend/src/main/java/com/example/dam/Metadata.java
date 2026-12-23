package com.example.dam;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

/** What people write about a file. Anything left out is empty. */
record Metadata(String title, String description, List<String> tags) {

	private static final int MAX_TITLE = 200;

	private static final int MAX_DESCRIPTION = 2000;

	private static final int MAX_TAGS = 20;

	private static final int MAX_TAG = 50;

	/** Trimmed and checked, with tags that differ only in case removed. */
	Metadata cleaned() {
		Set<String> seen = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
		List<String> kept = new ArrayList<>();
		for (String tag : tags == null ? List.<String>of() : tags) {
			String stripped = tag == null ? "" : tag.strip();
			// Commas are refused because people type tags as a comma separated list.
			if (stripped.isEmpty() || stripped.length() > MAX_TAG || stripped.contains(",")) {
				throw DamException.invalid("A tag must be 1 to " + MAX_TAG + " characters, without commas");
			}
			if (seen.add(stripped)) {
				kept.add(stripped);
			}
		}
		if (kept.size() > MAX_TAGS) {
			throw DamException.invalid("A file can have at most " + MAX_TAGS + " tags");
		}
		return new Metadata(limited("title", title, MAX_TITLE),
				limited("description", description, MAX_DESCRIPTION), kept);
	}

	private static String limited(String field, String value, int max) {
		String stripped = value == null ? "" : value.strip();
		if (stripped.length() > max) {
			throw DamException.invalid("The " + field + " can be at most " + max + " characters");
		}
		return stripped;
	}
}
