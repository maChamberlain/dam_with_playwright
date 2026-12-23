package com.example.dam;

import java.util.List;

/**
 * An uploaded file as the API exposes it. The path is relative to the asset root. The thumbnail is
 * "none" for files that do not get one, otherwise "pending", "ready" or "failed".
 */
record Asset(String name, String path, String mimeType, long size, String thumbnail,
		String title, String description, List<String> tags) {
}
