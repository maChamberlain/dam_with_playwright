package com.example.dam;

import java.util.regex.Pattern;

import javax.jcr.Node;
import javax.jcr.Repository;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.apache.jackrabbit.commons.JcrUtils;
import org.springframework.stereotype.Component;

/** Sessions and paths under the asset root. */
@Component
class DamContent {

	private static final String ROOT = "/content/dam";

	private static final Pattern FORBIDDEN = Pattern.compile("[/:\\[\\]|*]");

	private final Repository repository;

	DamContent(Repository repository) throws RepositoryException {
		this.repository = repository;
		inSession(session -> {
			JcrUtils.getOrCreateByPath(ROOT, "nt:folder", session);
			session.save();
			return null;
		});
	}

	interface SessionWork<T, E extends Exception> {
		T run(Session session) throws RepositoryException, E;
	}

	/** One session per operation. Permissions are a later plan, so this uses Oak's default admin. */
	<T, E extends Exception> T inSession(SessionWork<T, E> work) throws RepositoryException, E {
		Session session = repository.login(new SimpleCredentials("admin", "admin".toCharArray()));
		try {
			return work.run(session);
		}
		finally {
			session.logout();
		}
	}

	interface ChildFactory {
		Node addTo(Node parent) throws RepositoryException;
	}

	/**
	 * Adds a named child to a folder and saves it. Synchronized because Oak merges identical
	 * concurrent additions instead of rejecting them. This only protects a single server instance.
	 */
	synchronized Node addChild(Session session, String folder, String name, ChildFactory factory)
			throws RepositoryException {
		session.refresh(false);
		Node parent = folder(session, folder);
		if (parent.hasNode(name)) {
			String kind = parent.getNode(name).isNodeType("nt:folder") ? "folder" : "file";
			throw DamException.duplicate("A " + kind + " with that name already exists");
		}
		Node child = factory.addTo(parent);
		session.save();
		return child;
	}

	/** The folder at a path relative to the asset root. */
	static Node folder(Session session, String path) throws RepositoryException {
		if ("/".equals(path)) {
			return session.getNode(ROOT);
		}
		if (path == null || !path.startsWith("/")) {
			throw DamException.invalid("A folder path must start with /");
		}
		// Checking every segment also stops ".." from escaping the asset root.
		for (String segment : path.substring(1).split("/", -1)) {
			requireValidName("folder", segment);
		}
		if (!session.nodeExists(ROOT + path) || !session.getNode(ROOT + path).isNodeType("nt:folder")) {
			throw DamException.notFound();
		}
		return session.getNode(ROOT + path);
	}

	static void requireValidName(String kind, String name) {
		if (name == null || name.isBlank() || !name.equals(name.strip()) || ".".equals(name) || "..".equals(name)
				|| FORBIDDEN.matcher(name).find()) {
			throw DamException.invalid(
					"A " + kind + " name cannot be blank, start or end with a space, be . or .., or contain / : [ ] | *");
		}
	}

	static String relativePath(Node node) throws RepositoryException {
		return node.getPath().substring(ROOT.length());
	}
}
