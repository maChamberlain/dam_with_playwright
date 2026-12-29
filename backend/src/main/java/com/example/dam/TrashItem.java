package com.example.dam;

import java.time.Instant;
import java.util.Set;

/**
 * A deleted file or folder. The kind is "file" or "folder", and the path is where it was. The name
 * has a number if the trash holds others that were in the same place.
 */
record TrashItem(String id, String kind, String name, String path, Instant deleted, String deletedBy, Set<Permission> may) {
}
