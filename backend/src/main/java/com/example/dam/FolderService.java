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
	void delete(String path, boolean recursive) throws RepositoryException {
		if ("/".equals(path)) {
			throw DamException.invalid("The top folder cannot be deleted");
		}
		content.inSession(session -> content.change(session, current -> {
			Node folder = DamContent.folder(current, path);
			if (!recursive && folder.getNodes().hasNext()) {
				throw DamException.notEmpty();
			}
			trash.add(folder);
			return null;
		}));
	}

	/** Renames a folder, moves it, or both. Its contents go with it. */
	Folder move(String path, Destination destination) throws RepositoryException {
		if ("/".equals(path)) {
			throw DamException.invalid("The top folder cannot be moved");
		}
		return content.inSession(session -> content.change(session,
				current -> toFolder(DamContent.move(DamContent.folder(current, path), destination))));
	}

	Folder create(String parent, String name) throws RepositoryException {
		DamContent.requireValidName("folder", name);
		return content.inSession(session -> toFolder(content.addFolder(session, parent, name)));
	}

	List<Folder> list(String parent) throws RepositoryException {
		return content.inSession(session -> {
			List<Folder> folders = new ArrayList<>();
			NodeIterator children = DamContent.folder(session, parent).getNodes();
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

	static Folder toFolder(Node node) throws RepositoryException {
		return new Folder(node.getName(), DamContent.relativePath(node), DamContent.protectedBy(node));
	}
}
