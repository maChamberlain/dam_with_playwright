package com.example.dam;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.springframework.stereotype.Service;

@Service
class FolderService {

	private final DamContent content;

	private final TrashService trash;

	FolderService(DamContent content, TrashService trash) {
		this.content = content;
		this.trash = trash;
	}

	/** Moves a folder to the trash. Anything in it goes too, but only if that was asked for. */
	String delete(String path, boolean recursive) throws RepositoryException {
		if ("/".equals(path)) {
			throw DamException.invalid("The top folder cannot be deleted");
		}
		return content.inSession(session -> content.change(session, current -> {
			Node folder = DamContent.folder(current, path, Permission.EDIT);
			Access.requireInside(folder, Permission.EDIT, path);
			if (!recursive && folder.getNodes().hasNext()) {
				throw DamException.notEmpty();
			}
			return trash.add(folder);
		}));
	}

	/** Renames a folder, moves it, or both. Its contents go with it. */
	Folder move(String path, Destination destination) throws RepositoryException {
		if ("/".equals(path)) {
			throw DamException.invalid("The top folder cannot be moved");
		}
		return content.inSession(session -> content.change(session, current -> {
			Node folder = DamContent.folder(current, path, Permission.EDIT);
			Access.requireInside(folder, Permission.EDIT, path);
			return toFolder(DamContent.move(folder, destination));
		}));
	}

	Folder create(String parent, String name) throws RepositoryException {
		DamContent.requireValidName("folder", name);
		return content.inSession(session -> toFolder(content.addFolder(session, parent, name)));
	}

	/** Those that someone may view, or that are on the way to something they may view. */
	List<Folder> list(String parent) throws RepositoryException {
		return content.inSession(session -> {
			List<Folder> folders = new ArrayList<>();
			NodeIterator children = DamContent.folderToPass(session, parent).getNodes();
			Shown shown = new Shown(session);
			while (children.hasNext()) {
				Node child = children.nextNode();
				if (shown.includes(child)) {
					folders.add(toFolder(child, shown));
				}
			}
			folders.sort(Comparator.comparing(Folder::name, String.CASE_INSENSITIVE_ORDER));
			return folders;
		});
	}

	static Folder toFolder(Node node) throws RepositoryException {
		return toFolder(node, new Shown(node.getSession()));
	}

	private static Folder toFolder(Node node, Shown shown) throws RepositoryException {
		return new Folder(node.getName(), DamContent.relativePath(node), DamContent.protectedBy(node),
				Access.allowed(node), shown.anyIn(node));
	}

	/** Which folders are there for whoever sent the request. */
	private static final class Shown {

		private final Session session;

		private List<String> openings;

		Shown(Session session) {
			this.session = session;
		}

		boolean includes(Node node) throws RepositoryException {
			if (!node.isNodeType("nt:folder")) {
				return false;
			}
			if (Access.canView(node)) {
				return true;
			}
			// Only looked up when it is needed, and once.
			openings = openings == null ? Access.openings(session) : openings;
			return Access.leadsTo(node, openings);
		}

		boolean anyIn(Node folder) throws RepositoryException {
			NodeIterator children = folder.getNodes();
			while (children.hasNext()) {
				if (includes(children.nextNode())) {
					return true;
				}
			}
			return false;
		}
	}
}
