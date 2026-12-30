package com.example.dam;

/**
 * Something in a deleted folder. The kind is "file" or "folder", and the path is where it was. Only a file has a
 * size, in bytes.
 */
record TrashContent(String name, String kind, String path, Long size) {
}
