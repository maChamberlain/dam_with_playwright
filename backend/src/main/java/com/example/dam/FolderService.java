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

	FolderService(DamContent content) {
		this.content = content;
	}

	Folder create(String parent, String name) throws RepositoryException {
		DamContent.requireValidName("folder", name);
		return content.inSession(session -> toFolder(
				content.addChild(session, parent, name, node -> node.addNode(name, "nt:folder"))));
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

	private static Folder toFolder(Node node) throws RepositoryException {
		return new Folder(node.getName(), DamContent.relativePath(node));
	}
}
