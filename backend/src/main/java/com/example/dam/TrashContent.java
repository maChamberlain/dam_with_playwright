package com.example.dam;

import java.util.Set;

/**
 * Something in a deleted folder. The kind is "file" or "folder", and the path is where it was. Only a file has a
 * size, in bytes. May is what whoever asks may do with it.
 */
record TrashContent(String name, String kind, String path, Long size, Set<Permission> may) {
}
