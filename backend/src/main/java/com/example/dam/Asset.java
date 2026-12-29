package com.example.dam;

import java.time.Instant;
import java.util.List;

/**
 * An uploaded file as the API exposes it. The path is relative to the asset root. The thumbnail is
 * "none" for files that do not get one, otherwise "pending", "ready" or "failed". Modified is when the
 * contents last changed. In search results, foundIn names the attachments that matched.
 */
record Asset(String name, String path, String mimeType, long size, String thumbnail,
		String title, String description, List<String> tags, Instant modified,
		List<Attachment> attachments, List<String> foundIn) {

	Asset withFoundIn(List<String> names) {
		return new Asset(name, path, mimeType, size, thumbnail, title, description, tags, modified, attachments, names);
	}
}
