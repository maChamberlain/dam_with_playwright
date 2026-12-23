package com.example.dam;

/** An uploaded file as the API exposes it. The path is relative to the asset root. */
record Asset(String name, String path, String mimeType, long size) {
}
