package com.example.dam;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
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
	 * through {@link DamContent#change}.
	 */
	void add(Node node) throws RepositoryException {
		DamContent.requireAllFree(node);
		Session session = node.getSession();
		String path = DamContent.relativePath(node);
		Set<String> names = namesFrom(session, parentOf(path));
		String name = node.isNodeType("nt:folder") ? FreeName.forFolder(node.getName(), names::contains)
				: FreeName.forFile(node.getName(), names::contains);
		Node entry = session.getNode(ROOT).addNode(UUID.randomUUID().toString());
		entry.setProperty("path", path);
		entry.setProperty("name", name);
		entry.setProperty("deleted", Instant.now().toString());
		entry.setProperty("deletedBy", Who.name());
		session.move(node.getPath(), entry.getPath() + "/" + node.getName());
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

	/** Everything in the trash, latest first. */
	List<TrashItem> list() throws RepositoryException {
		return content.inSession(session -> {
			List<TrashItem> items = new ArrayList<>();
			NodeIterator entries = session.getNode(ROOT).getNodes();
			while (entries.hasNext()) {
				Node entry = entries.nextNode();
				Node node = nodeIn(entry);
				items.add(new TrashItem(entry.getName(), node.isNodeType("nt:folder") ? "folder" : "file",
						nameOf(entry), entry.getProperty("path").getString(),
						Instant.parse(entry.getProperty("deleted").getString()),
						entry.hasProperty("deletedBy") ? entry.getProperty("deletedBy").getString() : null));
			}
			items.sort(Comparator.comparing(TrashItem::deleted).reversed());
			return items;
		});
	}

	/**
	 * Puts an item back where it was. Folders on the way there that are gone are created again, but
	 * nothing else that was in them comes back. A file whose name is taken gets a number. A
	 * folder joins one that has taken its place, but stays in the trash if a file has.
	 */
	Restored restore(String id) throws RepositoryException {
		return content.inSession(session -> content.change(session, current -> {
			Node entry = entry(current, id);
			String parent = parentOf(entry.getProperty("path").getString());
			DamContent.createMissingFolders(current, parent);
			Node node = nodeIn(entry);
			Node folder = DamContent.folder(current, parent);
			List<String> left = new ArrayList<>();
			if (canMerge(node, folder)) {
				merge(node, folder.getNode(node.getName()), left);
				node = folder.getNode(node.getName());
			}
			else {
				node = DamContent.move(node, new Destination(parent, node.getName()));
			}
			if (left.isEmpty()) {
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

	/** Moves what is in one folder to another. Notes the folders that have to stay, as files have their names. */
	private static void merge(Node from, Node to, List<String> left) throws RepositoryException {
		// Listed first, as moving nodes changes what is being read.
		List<Node> children = new ArrayList<>();
		from.getNodes().forEachRemaining(child -> children.add((Node) child));
		for (Node child : children) {
			String name = child.getName();
			if (AttachmentService.isContainer(child)) {
				AttachmentService.moveAll(from, to);
			}
			else if (child.isNodeType("nt:file") || !to.hasNode(name)) {
				DamContent.move(child, new Destination(DamContent.relativePath(to), name));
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
			remove(entry);
			return path;
		}));
	}

	/** Deletes everything in the trash for good. */
	void empty() throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			NodeIterator entries = current.getNode(ROOT).getNodes();
			while (entries.hasNext()) {
				remove(entries.nextNode());
			}
			return null;
		}));
	}

	private void remove(Node entry) throws RepositoryException {
		thumbnails.removeAll(nodeIn(entry));
		entry.remove();
	}

	private static Node entry(Session session, String id) throws RepositoryException {
		// Compared with the names there are, so that no id can lead anywhere else.
		NodeIterator entries = session.getNode(ROOT).getNodes();
		while (entries.hasNext()) {
			Node entry = entries.nextNode();
			if (entry.getName().equals(id)) {
				return entry;
			}
		}
		throw DamException.notFound("That is no longer in the trash");
	}

	private static Node nodeIn(Node entry) throws RepositoryException {
		return entry.getNodes().nextNode();
	}
}
