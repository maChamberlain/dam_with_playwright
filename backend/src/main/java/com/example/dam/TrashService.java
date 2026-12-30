package com.example.dam;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.jackrabbit.commons.JcrUtils;
import org.springframework.stereotype.Service;

/**
 * Keeps deleted files and folders until they are restored or deleted for good. Each one is under a
 * node of its own, so that items with the same name do not clash, and outside the asset tree, so
 * that lists and searches do not find it.
 */
@Service
class TrashService {

	private static final String ROOT = "/var/dam/trash";

	private final DamContent content;

	private final ThumbnailService thumbnails;

	TrashService(DamContent content, ThumbnailService thumbnails) throws RepositoryException {
		this.content = content;
		this.thumbnails = thumbnails;
		content.inSession(session -> {
			JcrUtils.getOrCreateByPath(ROOT, "nt:unstructured", session);
			session.save();
			return null;
		});
	}

	/**
	 * Moves a file or folder here. If others from the same place have its name, it is shown with a
	 * number while it is here. The node keeps its own name, to be restored under. The caller saves,
	 * through {@link DamContent#change}. Returns the id of the item.
	 */
	String add(Node node) throws RepositoryException {
		DamContent.requireAllFree(node);
		Session session = node.getSession();
		String path = DamContent.relativePath(node);
		Set<String> names = namesFrom(session, parentOf(path));
		String name = node.isNodeType("nt:folder") ? FreeName.forFolder(node.getName(), names::contains)
				: FreeName.forFile(node.getName(), names::contains);
		Node entry = session.getNode(ROOT).addNode(UUID.randomUUID().toString());
		Access.keepInTrash(entry, Access.inherited(node));
		entry.setProperty("path", path);
		entry.setProperty("name", name);
		entry.setProperty("deleted", Instant.now().toString());
		entry.setProperty("deletedBy", Who.name());
		session.move(node.getPath(), entry.getPath() + "/" + node.getName());
		return entry.getName();
	}

	/** The names in the trash of what was in this folder. */
	private static Set<String> namesFrom(Session session, String folder) throws RepositoryException {
		Set<String> names = new HashSet<>();
		NodeIterator entries = session.getNode(ROOT).getNodes();
		while (entries.hasNext()) {
			Node entry = entries.nextNode();
			if (parentOf(entry.getProperty("path").getString()).equals(folder)) {
				names.add(nameOf(entry));
			}
		}
		return names;
	}

	private static String nameOf(Node entry) throws RepositoryException {
		// Items deleted before names were numbered do not have this.
		return entry.hasProperty("name") ? entry.getProperty("name").getString() : nodeIn(entry).getName();
	}

	private static String parentOf(String path) {
		int slash = path.lastIndexOf('/');
		return slash == 0 ? "/" : path.substring(0, slash);
	}

	/** Everything in the trash that someone may view, latest first. */
	List<TrashItem> list() throws RepositoryException {
		return content.inSession(session -> {
			List<TrashItem> items = new ArrayList<>();
			NodeIterator entries = session.getNode(ROOT).getNodes();
			while (entries.hasNext()) {
				Node entry = entries.nextNode();
				Node node = nodeIn(entry);
				if (!Access.canView(node)) {
					continue;
				}
				items.add(new TrashItem(entry.getName(), node.isNodeType("nt:folder") ? "folder" : "file",
						nameOf(entry), entry.getProperty("path").getString(),
						Instant.parse(entry.getProperty("deleted").getString()),
						entry.hasProperty("deletedBy") ? entry.getProperty("deletedBy").getString() : null,
						Access.allowed(node)));
			}
			items.sort(Comparator.comparing(TrashItem::deleted).reversed());
			return items;
		});
	}

	/**
	 * What someone may view in a deleted folder, folders first. The path is of a folder in it, by where it was, or
	 * null for the deleted folder itself.
	 */
	List<TrashContent> contents(String id, String path) throws RepositoryException {
		return content.inSession(session -> {
			Node entry = entry(session, id);
			String wanted = path == null ? entry.getProperty("path").getString() : path;
			Node folder = inside(entry, wanted);
			if (folder == null || !folder.isNodeType("nt:folder")) {
				throw DamException.notFound();
			}
			List<TrashContent> contents = new ArrayList<>();
			NodeIterator children = folder.getNodes();
			while (children.hasNext()) {
				Node child = children.nextNode();
				boolean isFolder = child.isNodeType("nt:folder");
				if ((isFolder || child.isNodeType("nt:file")) && Access.canView(child)) {
					contents.add(new TrashContent(child.getName(), isFolder ? "folder" : "file",
							wanted + "/" + child.getName(),
							isFolder ? null : child.getNode("jcr:content").getProperty("jcr:data").getLength(),
							Access.allowed(child)));
				}
			}
			contents.sort(Comparator.comparing(TrashContent::kind).reversed()
					.thenComparing(TrashContent::name, String.CASE_INSENSITIVE_ORDER));
			return contents;
		});
	}

	/** What was at this path, if it is in the entry and may be viewed. Otherwise null. */
	private static Node inside(Node entry, String path) throws RepositoryException {
		String top = entry.getProperty("path").getString();
		Node node = nodeIn(entry);
		if (path.equals(top)) {
			return node;
		}
		if (!path.startsWith(top + "/")) {
			return null;
		}
		for (String name : path.substring(top.length() + 1).split("/", -1)) {
			node = viewable(node, name);
			if (node == null) {
				return null;
			}
		}
		return node;
	}

	private static Node viewable(Node folder, String name) throws RepositoryException {
		if (!folder.isNodeType("nt:folder")) {
			return null;
		}
		// Compared with the names there are, so that no name can lead anywhere else.
		NodeIterator children = folder.getNodes();
		while (children.hasNext()) {
			Node child = children.nextNode();
			if (child.getName().equals(name) && !AttachmentService.isContainer(child) && Access.canView(child)) {
				return child;
			}
		}
		return null;
	}

	/**
	 * Puts an item back where it was. Folders on the way there that are gone are created again, but
	 * nothing else that was in them comes back. A file whose name is taken gets a number. A
	 * folder joins one that has taken its place, but stays in the trash if a file has. With a path, only what
	 * was there is put back, out of a deleted folder. The rest of that stays in the trash.
	 */
	Restored restore(String id, String wanted) throws RepositoryException {
		return content.inSession(session -> content.change(session, current -> {
			Node entry = entry(current, id);
			String top = entry.getProperty("path").getString();
			String path = wanted == null ? top : wanted;
			String parent = parentOf(path);
			Node node = inside(entry, path);
			if (node == null) {
				throw gone();
			}
			Access.require(node, Permission.EDIT, path);
			Access.requireInside(node, Permission.EDIT, path);
			DamContent.createMissingFolders(current, parent);
			Node folder = DamContent.folder(current, parent, Permission.EDIT);
			List<String> left = new ArrayList<>();
			if (canMerge(node, folder)) {
				Node joined = folder.getNode(node.getName());
				merge(node, joined, left);
				if (left.isEmpty()) {
					node.remove();
				}
				node = joined;
			}
			else {
				node = moveBack(node, new Destination(parent, node.getName()));
			}
			if (left.isEmpty() && path.equals(top)) {
				entry.remove();
			}
			return new Restored(DamContent.relativePath(node), left);
		}));
	}

	/** Whether the node is a folder, and the parent already has a folder with its name. */
	private static boolean canMerge(Node node, Node parent) throws RepositoryException {
		return node.isNodeType("nt:folder") && parent.hasNode(node.getName())
				&& parent.getNode(node.getName()).isNodeType("nt:folder");
	}

	/** Nobody may do more with it afterwards than while it was in the trash. */
	private static Node moveBack(Node node, Destination destination) throws RepositoryException {
		Map<String, Set<Permission>> before = Access.inherited(node);
		// Its own settings go with it.
		before.keySet().removeAll(Access.own(node).keySet());
		Node moved = DamContent.move(node, destination);
		Access.limit(moved, before);
		return moved;
	}

	/** Moves what is in one folder to another, which gets as strict as the first. Notes the folders that have to stay, as files have their names. */
	private static void merge(Node from, Node to, List<String> left) throws RepositoryException {
		Access.require(to, Permission.EDIT, DamContent.relativePath(to));
		Map<String, Set<Permission>> before = Access.inherited(from);
		before.putAll(Access.own(from));
		Access.limit(to, before);
		// Listed first, as moving nodes changes what is being read.
		List<Node> children = new ArrayList<>();
		from.getNodes().forEachRemaining(child -> children.add((Node) child));
		for (Node child : children) {
			String name = child.getName();
			if (AttachmentService.isContainer(child)) {
				AttachmentService.moveAll(from, to);
			}
			else if (child.isNodeType("nt:file") || !to.hasNode(name)) {
				moveBack(child, new Destination(DamContent.relativePath(to), name));
			}
			else if (canMerge(child, to)) {
				merge(child, to.getNode(name), left);
				if (!child.hasNodes()) {
					child.remove();
				}
			}
			else {
				left.add(DamContent.relativePath(to) + "/" + name);
			}
		}
	}

	/** Deletes an item for good. Returns where it was. */
	String delete(String id) throws RepositoryException {
		return content.inSession(session -> content.change(session, current -> {
			Node entry = entry(current, id);
			String path = entry.getProperty("path").getString();
			Access.require(nodeIn(entry), Permission.DELETE, path);
			Access.requireInside(nodeIn(entry), Permission.DELETE, path);
			remove(entry);
			return path;
		}));
	}

	/** Deletes everything in the trash for good that someone may delete for good. The rest stays. */
	void empty() throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			NodeIterator entries = current.getNode(ROOT).getNodes();
			while (entries.hasNext()) {
				Node entry = entries.nextNode();
				if (canDelete(entry)) {
					remove(entry);
				}
			}
			return null;
		}));
	}

	private static boolean canDelete(Node entry) throws RepositoryException {
		Node node = nodeIn(entry);
		if (!Access.allowed(node).contains(Permission.DELETE)) {
			return false;
		}
		try {
			Access.requireInside(node, Permission.DELETE, "");
			return true;
		}
		catch (DamException refusal) {
			return false;
		}
	}

	private void remove(Node entry) throws RepositoryException {
		thumbnails.removeAll(nodeIn(entry));
		entry.remove();
	}

	/** What someone may not view is not there for them. */
	private static Node entry(Session session, String id) throws RepositoryException {
		// Compared with the names there are, so that no id can lead anywhere else.
		NodeIterator entries = session.getNode(ROOT).getNodes();
		while (entries.hasNext()) {
			Node entry = entries.nextNode();
			if (entry.getName().equals(id) && Access.canView(nodeIn(entry))) {
				return entry;
			}
		}
		throw gone();
	}

	private static DamException gone() {
		return DamException.notFound("That is no longer in the trash");
	}

	private static Node nodeIn(Node entry) throws RepositoryException {
		return entry.getNodes().nextNode();
	}
}
