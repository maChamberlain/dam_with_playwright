package com.example.dam;

import javax.jcr.RepositoryException;

/** Finds a name that is not taken, by adding a number: logo.jpg, logo(1).jpg, logo(2).jpg. */
final class FreeName {

	interface Taken {
		boolean test(String name) throws RepositoryException;
	}

	private FreeName() {
	}

	/** The number goes before the extension, so that the file still opens as what it is. */
	static String forFile(String name, Taken taken) throws RepositoryException {
		int dot = name.lastIndexOf('.');
		// A name such as .env is all name and no extension.
		int end = dot > 0 ? dot : name.length();
		return find(name, name.substring(0, end), name.substring(end), taken);
	}

	/** A folder has no extension, whatever its name looks like. */
	static String forFolder(String name, Taken taken) throws RepositoryException {
		return find(name, name, "", taken);
	}

	private static String find(String name, String before, String after, Taken taken) throws RepositoryException {
		String candidate = name;
		for (int number = 1; taken.test(candidate); number++) {
			candidate = before + "(" + number + ")" + after;
		}
		return candidate;
	}
}
