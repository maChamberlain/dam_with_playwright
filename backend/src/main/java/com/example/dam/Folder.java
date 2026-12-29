package com.example.dam;

/**
 * A folder as the API exposes it. The path is relative to the asset root. ProtectedBy is the path of what
 * has to be freed before it can change: its own, that of a folder it is in, or null.
 */
record Folder(String name, String path, String protectedBy) {
}
