package com.example.dam;

import java.util.Set;

/**
 * A folder as the API exposes it. The path is relative to the asset root. ProtectedBy is the path of what
 * has to be freed before it can change: its own, that of a folder it is in, or null.
 * May is what whoever asks may do with it. Nothing, if it is only on the way to something they may view.
 * HasFolders is whether a list of what is in it would show them any folder.
 */
record Folder(String name, String path, String protectedBy, Set<Permission> may, boolean hasFolders) {
}
