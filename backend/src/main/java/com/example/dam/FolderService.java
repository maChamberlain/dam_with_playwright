package com.example.dam;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.Repository;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.apache.jackrabbit.commons.JcrUtils;
import org.springframework.stereotype.Service;

@Service
class FolderService {

	private static final String ROOT = "/content/dam";

	private static final Pattern FORBIDDEN = Pattern.compile("[/:\\[\\]|*]");

	private final Repository repository;

	FolderService(Repository repository) throws RepositoryException {
		this.repository = repository;
		inSession(session -> {
			JcrUtils.getOrCreateByPath(ROOT, "nt:folder", session);
			session.save();
			return null;
		});
	}

	/**
	 * Synchronized because Oak merges identical concurrent additions instead of
	 * rejecting them. This only protects a single server instance.
	 */
	synchronized Folder create(String parent, String name) throws RepositoryException {
		requireValidName(name);
		return inSession(session -> {
			Node parentNode = node(session, parent);
			if (parentNode.hasNode(name)) {
				throw FolderException.duplicate();
			}
			Node node = parentNode.addNode(name, "nt:folder");
			session.save();
			return toFolder(node);
		});
	}

	List<Folder> list(String parent) throws RepositoryException {
		return inSession(session -> {
			List<Folder> folders = new ArrayList<>();
			NodeIterator children = node(session, parent).getNodes();
			while (children.hasNext()) {
				Node child = children.nextNode();
				if (child.isNodeType("nt:folder")) {
					folders.add(toFolder(child));
				}
			}
			folders.sort(Comparator.comparing(Folder::name, String.CASE_INSENSITIVE_ORDER));
			return folders;
		});
	}

	private static Node node(Session session, String path) throws RepositoryException {
		if ("/".equals(path)) {
			return session.getNode(ROOT);
		}
		if (path == null || !path.startsWith("/")) {
			throw FolderException.invalid("A folder path must start with /");
		}
		// Checking every segment also stops ".." from escaping the asset root.
		for (String segment : path.substring(1).split("/", -1)) {
			requireValidName(segment);
		}
		if (!session.nodeExists(ROOT + path)) {
			throw FolderException.notFound();
		}
		return session.getNode(ROOT + path);
	}

	private static void requireValidName(String name) {
		if (name == null || name.isBlank() || !name.equals(name.strip()) || ".".equals(name) || "..".equals(name)
				|| FORBIDDEN.matcher(name).find()) {
			throw FolderException.invalid(
					"A folder name cannot be blank, start or end with a space, be . or .., or contain / : [ ] | *");
		}
	}

	private static Folder toFolder(Node node) throws RepositoryException {
		return new Folder(node.getName(), node.getPath().substring(ROOT.length()));
	}

	private interface SessionWork<T> {
		T run(Session session) throws RepositoryException;
	}

	/** One session per operation. Permissions are a later plan, so this uses Oak's default admin. */
	private <T> T inSession(SessionWork<T> work) throws RepositoryException {
		Session session = repository.login(new SimpleCredentials("admin", "admin".toCharArray()));
		try {
			return work.run(session);
		}
		finally {
			session.logout();
		}
	}
}
