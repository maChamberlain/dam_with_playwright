package com.example.dam;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;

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
			List<String> openings = null;
			while (children.hasNext()) {
				Node child = children.nextNode();
				if (!child.isNodeType("nt:folder")) {
					continue;
				}
				boolean shown = Access.canView(child);
				if (!shown) {
					// Only looked up when it is needed, and once.
					openings = openings == null ? Access.openings(session) : openings;
					shown = Access.leadsTo(child, openings);
				}
				if (shown) {
					folders.add(toFolder(child));
				}
			}
			folders.sort(Comparator.comparing(Folder::name, String.CASE_INSENSITIVE_ORDER));
			return folders;
		});
	}

	static Folder toFolder(Node node) throws RepositoryException {
		return new Folder(node.getName(), DamContent.relativePath(node), DamContent.protectedBy(node),
				Access.allowed(node));
	}
}
