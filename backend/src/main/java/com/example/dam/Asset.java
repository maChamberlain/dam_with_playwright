package com.example.dam;

/**
 * An uploaded file as the API exposes it. The path is relative to the asset root. The thumbnail is
 * "none" for files that do not get one, otherwise "pending", "ready" or "failed".
 */
record Asset(String name, String path, String mimeType, long size, String thumbnail) {
}
