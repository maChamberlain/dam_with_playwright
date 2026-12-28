package com.example.dam;

import java.util.List;

/**
 * The result of a restore: where the item is now, and the paths of folders that stayed in the trash
 * because a file has their name.
 */
record Restored(String path, List<String> left) {
}
