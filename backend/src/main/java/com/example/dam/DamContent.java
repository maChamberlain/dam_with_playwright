package com.example.dam;

import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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

	static final String ROOT = "/content/dam";

	/** On what nobody may change, and on a folder whose contents nobody may change. */
	static final String PROTECTED = "dam:protected";

	static final String SEARCH = "SELECT * FROM [nt:file] AS file WHERE ISDESCENDANTNODE(file, '" + ROOT
			+ "') AND (LOWER(NAME(file)) LIKE $pattern OR LOWER(file.[dam:title]) LIKE $pattern"
			+ " OR LOWER(file.[dam:tags]) LIKE $pattern)";

	/** Ordered by how well they match. */
	static final String SEARCH_ATTACHMENTS = "SELECT * FROM [dam:attachment] AS attachment WHERE"
			+ " ISDESCENDANTNODE(attachment, '" + ROOT + "') AND CONTAINS(attachment.*, $words)"
			+ " ORDER BY [jcr:score] DESC";

	/** Everything between words, as the index splits text. The 's of a possessive is not a word. */
	private static final Pattern BETWEEN_WORDS = Pattern.compile("(['’]s(?![\\p{L}\\p{N}])|[^\\p{L}\\p{M}\\p{N}])+");

	private static final Pattern FORBIDDEN = Pattern.compile("[/:\\[\\]|*]");

	private final Repository repository;

	DamContent(Repository repository) throws RepositoryException {
		this.repository = repository;
		inSession(session -> {
			registerNodeTypes(session, "dam:described", "dam.cnd");
			// Apart from the others, as a store may have been made before there were attachments.
			registerNodeTypes(session, "dam:attachable", "attachments.cnd");
			registerNodeTypes(session, PROTECTED, "protection.cnd");
			registerNodeTypes(session, Who.MIXIN, "tracked.cnd");
			registerNodeTypes(session, Access.MIXIN, "permissions.cnd");
			FullTextIndex.define(session);
			JcrUtils.getOrCreateByPath(ROOT, "nt:folder", session);
			session.save();
			return null;
		});
	}

	/** Registers the types in a file, unless the store already has the one that is named. */
	private static void registerNodeTypes(Session session, String type, String file) throws RepositoryException {
		if (session.getWorkspace().getNodeTypeManager().hasNodeType(type)) {
			return;
		}
		try (Reader definitions = new InputStreamReader(new ClassPathResource(file).getInputStream(),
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

	/** One session per operation, as Oak's admin. What someone may do is checked by {@link Access}. */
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
		Node addTo(Node parent, String name) throws RepositoryException;
	}

	/** Adds a folder and saves it. Refused if the name is taken. */
	Node addFolder(Session session, String parent, String name) throws RepositoryException {
		return addChild(session, parent, node -> {
			requireNameFree(node, name);
			return node.addNode(name, "nt:folder");
		});
	}

	/** Adds a file and saves it. It gets a number if the name is taken. */
	Node addFile(Session session, String folder, String name, ChildFactory factory) throws RepositoryException {
		return addChild(session, folder, node -> factory.addTo(node, FreeName.forFile(name, node::hasNode)));
	}

	private interface Addition {
		Node to(Node parent) throws RepositoryException;
	}

	/**
	 * Adds a child to a folder and saves it. Synchronized because Oak merges identical
	 * concurrent additions instead of rejecting them. This only protects a single server instance.
	 */
	private synchronized Node addChild(Session session, String folder, Addition addition)
			throws RepositoryException {
		session.refresh(false);
		Node parent = folder(session, folder, Permission.EDIT);
		requireFree(parent);
		Node child = addition.to(parent);
		session.save();
		return child;
	}

	private static void requireNameFree(Node parent, String name) throws RepositoryException {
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

	/**
	 * Moves a file or folder. If the name is taken, a file gets a number and a folder is refused. The
	 * caller saves, through {@link #change}.
	 */
	static Node move(Node node, Destination destination) throws RepositoryException {
		String name = destination.name();
		requireValidName(node.isNodeType("nt:folder") ? "folder" : "file", name);
		Session session = node.getSession();
		Node parent = folder(session, destination.folder(), Permission.EDIT);
		if ((parent.getPath() + "/").startsWith(node.getPath() + "/")) {
			throw DamException.invalid("A folder cannot be moved into itself");
		}
		requireAllFree(node);
		requireFree(parent);
		String prefix = parent.getPath() + "/";
		// What is being moved does not stand in its own way.
		FreeName.Taken taken = other -> parent.hasNode(other) && !(prefix + other).equals(node.getPath());
		String target = prefix + (node.isNodeType("nt:file") ? FreeName.forFile(name, taken) : name);
		if (target.equals(node.getPath())) {
			return node;
		}
		requireNameFree(parent, target.substring(prefix.length()));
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

	/**
	 * The attachments that have every word of the text, by the path of their file or folder. Those with whole
	 * words come before those where a word only starts the same, and better matches first.
	 */
	static Map<String, List<String>> searchAttachments(Session session, String text) throws RepositoryException {
		// Only words are left, in lower case, so nothing in the text can act as an operator.
		List<String> words = BETWEEN_WORDS.splitAsStream(text.toLowerCase(Locale.ROOT))
				.filter(word -> !word.isEmpty())
				.toList();
		Map<String, List<String>> found = new LinkedHashMap<>();
		if (words.isEmpty()) {
			return found;
		}
		for (String wanted : List.of(String.join(" ", words), String.join("* ", words) + "*")) {
			Query query = session.getWorkspace().getQueryManager().createQuery(SEARCH_ATTACHMENTS, Query.JCR_SQL2);
			query.bindValue("words", session.getValueFactory().createValue(wanted));
			NodeIterator attachments = query.execute().getNodes();
			while (attachments.hasNext()) {
				Node attachment = attachments.nextNode();
				List<String> names = found.computeIfAbsent(attachment.getParent().getParent().getPath(),
						owner -> new ArrayList<>());
				if (!names.contains(attachment.getName())) {
					names.add(attachment.getName());
				}
			}
		}
		found.values().forEach(names -> names.sort(String.CASE_INSENSITIVE_ORDER));
		return found;
	}

	/** Creates the folders on a path that do not exist, all empty. The caller saves. */
	static void createMissingFolders(Session session, String path) throws RepositoryException {
		Node folder = session.getNode(ROOT);
		for (String name : path.substring(1).split("/")) {
			if (name.isEmpty()) {
				continue;
			}
			if (!folder.hasNode(name)) {
				Access.require(folder, Permission.EDIT, relativePath(folder));
				requireFree(folder);
				folder.addNode(name, "nt:folder");
			}
			folder = folder.getNode(name);
			if (!folder.isNodeType("nt:folder")) {
				throw DamException.conflict("The folder " + relativePath(folder)
						+ " cannot be recreated, as a file now has that name");
			}
		}
	}

	/**
	 * The path of what protects a file or folder: its own, or that of the highest protected folder that it
	 * is in. Null if nothing does, which is also so for everything in the trash.
	 */
	static String protectedBy(Node node) throws RepositoryException {
		String found = null;
		for (Node each = node; each.getPath().startsWith(ROOT + "/"); each = each.getParent()) {
			if (each.isNodeType(PROTECTED)) {
				found = relativePath(each);
			}
		}
		return found;
	}

	/**
	 * Refuses to change what is protected. Every change to a file or folder, or to what is in or attached to
	 * it, calls this from inside {@link #change}, so that it cannot become protected in between.
	 */
	static void requireFree(Node node) throws RepositoryException {
		String path = protectedBy(node);
		if (path != null) {
			boolean folder = node.getSession().getNode(ROOT + path).isNodeType("nt:folder");
			throw DamException.locked("\"" + path + "\" is protected" + (folder ? ", with everything in it" : ""));
		}
	}

	/** As {@link #requireFree}, for a change that also takes everything inside a folder along. */
	static void requireAllFree(Node node) throws RepositoryException {
		requireFree(node);
		if (node.isNodeType("nt:folder")) {
			requireNothingProtectedIn(node);
		}
	}

	private static void requireNothingProtectedIn(Node folder) throws RepositoryException {
		NodeIterator children = folder.getNodes();
		while (children.hasNext()) {
			Node child = children.nextNode();
			if (child.isNodeType(PROTECTED)) {
				throw DamException.locked("\"" + relativePath(child)
						+ "\" is protected, so its folder cannot be moved, renamed or deleted");
			}
			if (child.isNodeType("nt:folder")) {
				requireNothingProtectedIn(child);
			}
		}
	}

	/**
	 * The file at a path relative to the asset root, for whoever sent the request to do something with. What
	 * they may not view is not there for them.
	 */
	static Node file(Session session, String path, Permission needed) throws RepositoryException {
		Node file = fileAt(session, path);
		if (!Access.canView(file)) {
			// The same as when the folder is not there, or this would tell that it is.
			throw canPass(file.getParent()) ? DamException.notFound("File not found") : DamException.notFound();
		}
		Access.require(file, needed, path);
		return file;
	}

	/** The folder at a path relative to the asset root, as {@link #file}. */
	static Node folder(Session session, String path, Permission needed) throws RepositoryException {
		Node folder = folderToPass(session, path);
		Access.require(folder, needed, path);
		return folder;
	}

	/** Also a folder that is only on the way to something they may view. Check what is in it. */
	static Node folderToPass(Session session, String path) throws RepositoryException {
		Node folder = folderAt(session, path);
		if (!canPass(folder)) {
			throw DamException.notFound();
		}
		return folder;
	}

	private static boolean canPass(Node folder) throws RepositoryException {
		// There is always a top folder, also when there is nothing in it for someone.
		return Access.canView(folder) || ROOT.equals(folder.getPath())
				|| Access.leadsTo(folder, Access.openings(folder.getSession()));
	}

	/** Anything at a path, without a check of permissions. For owners. */
	static Node fileOrFolder(Session session, String path) throws RepositoryException {
		if ("/".equals(path)) {
			return folderAt(session, path);
		}
		if (path == null || !path.startsWith("/")) {
			throw DamException.invalid("A path must start with /");
		}
		int slash = path.lastIndexOf('/');
		String name = path.substring(slash + 1);
		requireValidName("file or folder", name);
		Node parent = folderAt(session, slash == 0 ? "/" : path.substring(0, slash));
		if (!parent.hasNode(name) || AttachmentService.isContainer(parent.getNode(name))) {
			throw DamException.notFound("File or folder not found");
		}
		return parent.getNode(name);
	}

	/** Without a check of permissions. */
	private static Node fileAt(Session session, String path) throws RepositoryException {
		if (path == null || !path.startsWith("/")) {
			throw DamException.invalid("A file path must start with /");
		}
		int slash = path.lastIndexOf('/');
		String name = path.substring(slash + 1);
		requireValidName("file", name);
		Node folder = folderAt(session, slash == 0 ? "/" : path.substring(0, slash));
		if (!folder.hasNode(name) || !folder.getNode(name).isNodeType("nt:file")) {
			throw DamException.notFound("File not found");
		}
		return folder.getNode(name);
	}

	/** Without a check of permissions. */
	private static Node folderAt(Session session, String path) throws RepositoryException {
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
					("attachment".equals(kind) ? "An " : "A ") + kind
							+ " name cannot be blank, start or end with a space, be . or .., or contain / : [ ] | *");
		}
	}

	static String relativePath(Node node) throws RepositoryException {
		return ROOT.equals(node.getPath()) ? "/" : node.getPath().substring(ROOT.length());
	}
}
