package com.example.dam;

import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.Repository;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;
import javax.jcr.query.Query;

import org.apache.jackrabbit.commons.JcrUtils;
import org.apache.jackrabbit.commons.cnd.CndImporter;
import org.apache.jackrabbit.commons.cnd.ParseException;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** Sessions and paths under the asset root. */
@Component
class DamContent {

	private static final String ROOT = "/content/dam";

	static final String SEARCH = "SELECT * FROM [nt:file] AS file WHERE ISDESCENDANTNODE(file, '" + ROOT
			+ "') AND (LOWER(NAME(file)) LIKE $pattern OR LOWER(file.[dam:title]) LIKE $pattern"
			+ " OR LOWER(file.[dam:tags]) LIKE $pattern)";

	private static final Pattern FORBIDDEN = Pattern.compile("[/:\\[\\]|*]");

	private final Repository repository;

	DamContent(Repository repository) throws RepositoryException {
		this.repository = repository;
		inSession(session -> {
			registerNodeTypes(session);
			JcrUtils.getOrCreateByPath(ROOT, "nt:folder", session);
			session.save();
			return null;
		});
	}

	private static void registerNodeTypes(Session session) throws RepositoryException {
		if (session.getWorkspace().getNodeTypeManager().hasNodeType("dam:described")) {
			return;
		}
		try (Reader definitions = new InputStreamReader(new ClassPathResource("dam.cnd").getInputStream(),
				StandardCharsets.UTF_8)) {
			CndImporter.registerNodeTypes(definitions, session);
		}
		catch (IOException | ParseException exception) {
			throw new IllegalStateException("Cannot register the node types", exception);
		}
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
		requireFree(parent, name);
		Node child = factory.addTo(parent);
		session.save();
		return child;
	}

	private static void requireFree(Node parent, String name) throws RepositoryException {
		if (parent.hasNode(name)) {
			String kind = parent.getNode(name).isNodeType("nt:folder") ? "folder" : "file";
			throw DamException.duplicate("A " + kind + " with that name already exists");
		}
	}

	/**
	 * Changes existing content and saves it. One change at a time, so that two people saving the
	 * same file cannot conflict. The last one wins.
	 */
	synchronized <T> T change(Session session, SessionWork<T, RuntimeException> work) throws RepositoryException {
		session.refresh(false);
		T result = work.run(session);
		session.save();
		return result;
	}

	/** Moves a file or folder. The caller saves, through {@link #change}. */
	static Node move(Node node, Destination destination) throws RepositoryException {
		String name = destination.name();
		requireValidName(node.isNodeType("nt:folder") ? "folder" : "file", name);
		Session session = node.getSession();
		Node parent = folder(session, destination.folder());
		if ((parent.getPath() + "/").startsWith(node.getPath() + "/")) {
			throw DamException.invalid("A folder cannot be moved into itself");
		}
		String target = parent.getPath() + "/" + name;
		if (target.equals(node.getPath())) {
			return node;
		}
		requireFree(parent, name);
		session.move(node.getPath(), target);
		return session.getNode(target);
	}

	/**
	 * The files under the asset root whose name, title or tag contains the text, ignoring case, in no
	 * particular order.
	 */
	static List<Node> search(Session session, String text) throws RepositoryException {
		Query query = session.getWorkspace().getQueryManager().createQuery(SEARCH, Query.JCR_SQL2);
		// Escaped, so that % and _ are only themselves.
		String literal = text.toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
		query.bindValue("pattern", session.getValueFactory().createValue("%" + literal + "%"));
		List<Node> files = new ArrayList<>();
		NodeIterator found = query.execute().getNodes();
		while (found.hasNext()) {
			files.add(found.nextNode());
		}
		return files;
	}

	/** The file at a path relative to the asset root. */
	static Node file(Session session, String path) throws RepositoryException {
		if (path == null || !path.startsWith("/")) {
			throw DamException.invalid("A file path must start with /");
		}
		int slash = path.lastIndexOf('/');
		String name = path.substring(slash + 1);
		requireValidName("file", name);
		Node folder = folder(session, slash == 0 ? "/" : path.substring(0, slash));
		if (!folder.hasNode(name) || !folder.getNode(name).isNodeType("nt:file")) {
			throw DamException.notFound("File not found");
		}
		return folder.getNode(name);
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
