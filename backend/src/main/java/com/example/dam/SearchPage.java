package com.example.dam;

import java.util.List;

/**
 * Part of the files that a search finds, and every folder with an attachment that matched. The total
 * counts files only.
 */
record SearchPage(List<Asset> items, int total, int offset, int limit, List<FoundFolder> folders) {

	/** Names the attachments that matched. */
	record FoundFolder(String name, String path, List<String> foundIn) {
	}
}
