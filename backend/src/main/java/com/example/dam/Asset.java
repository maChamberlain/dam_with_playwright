package com.example.dam;

import java.time.Instant;
import java.util.List;
import java.util.Set;

/**
 * An uploaded file as the API exposes it. The path is relative to the asset root. The thumbnail is
 * "none" for files that do not get one, otherwise "pending", "ready" or "failed". Modified is when the
 * contents last changed. In search results, foundIn names the attachments that matched. ProtectedBy is the
 * path of what has to be freed before the file can change: its own, that of a folder it is in, or null.
 * Who uploaded and last changed it, and when, is null if that was before there were accounts.
 * May is what whoever asks may do with it.
 */
record Asset(String name, String path, String mimeType, long size, String thumbnail,
		String title, String description, List<String> tags, Instant modified,
		List<Attachment> attachments, List<String> foundIn, String protectedBy,
		String uploadedBy, String changedBy, Instant changed, Set<Permission> may) {

	Asset withFoundIn(List<String> names) {
		return new Asset(name, path, mimeType, size, thumbnail, title, description, tags, modified, attachments, names,
				protectedBy, uploadedBy, changedBy, changed, may);
	}
}
