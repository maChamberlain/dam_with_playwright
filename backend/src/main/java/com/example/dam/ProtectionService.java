package com.example.dam;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.springframework.stereotype.Service;

/** Protects files and folders from every change, and frees them. */
@Service
class ProtectionService {

	private final DamContent content;

	ProtectionService(DamContent content) {
		this.content = content;
	}

	/** What protects a folder, or null. */
	String ofFolder(String path) throws RepositoryException {
		return content.inSession(session -> DamContent.protectedBy(DamContent.folder(session, path)));
	}

	void protectFile(String path, boolean on) throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			Node file = DamContent.file(current, path);
			set(file, on);
			Who.changed(file);
			return null;
		}));
	}

	Folder protectFolder(String path, boolean on) throws RepositoryException {
		if ("/".equals(path)) {
			throw DamException.invalid("All assets cannot be protected");
		}
		return content.inSession(session -> content.change(session, current -> {
			Node folder = DamContent.folder(current, path);
			set(folder, on);
			return FolderService.toFolder(folder);
		}));
	}

	private static void set(Node node, boolean on) throws RepositoryException {
		// What a folder protects is freed at the folder.
		DamContent.requireFree(node.getParent());
		if (on) {
			node.addMixin(DamContent.PROTECTED);
		}
		else if (node.isNodeType(DamContent.PROTECTED)) {
			node.removeMixin(DamContent.PROTECTED);
		}
	}
}
