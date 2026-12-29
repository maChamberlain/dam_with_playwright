package com.example.dam;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Text documents that belong to a file or a folder. They are kept under its node, so they go wherever
 * it goes. Those of a folder count for every file inside it.
 */
@Service
class AttachmentService {

	static final int MAX_BYTES = 256 * 1024;

	private static final int MAX_ATTACHMENTS = 20;

	private static final String CONTAINER = "dam:attachments";

	private static final JsonMapper JSON = JsonMapper.builder()
			.enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
			.build();

	private final DamContent content;

	AttachmentService(DamContent content) {
		this.content = content;
	}

	/** Finds the file or folder that attachments belong to. */
	interface Owner {
		Node in(Session session, Permission needed) throws RepositoryException;
	}

	static Owner file(String path) {
		return (session, needed) -> DamContent.file(session, path, needed);
	}

	static Owner folder(String path) {
		return (session, needed) -> DamContent.folder(session, path, needed);
	}

	List<Attachment> list(Owner owner) throws RepositoryException {
		return content.inSession(session -> of(owner.in(session, Permission.VIEW)));
	}

	/**
	 * Everything that counts for a file: the attachments of the top folder, of each folder on the way, and
	 * its own. Names can be there more than once. The closest to the file is last. Whoever may view the file
	 * gets all of them, also from folders they may not view, as those count for it too.
	 */
	List<Applying> applying(String path, boolean withText) throws RepositoryException {
		return content.inSession(session -> {
			Node file = DamContent.file(session, path, Permission.VIEW);
			List<Node> owners = new ArrayList<>(List.of(file));
			while (!owners.getFirst().getPath().equals(DamContent.ROOT)) {
				owners.addFirst(owners.getFirst().getParent());
			}
			List<Applying> applying = new ArrayList<>();
			for (Node owner : owners) {
				for (Attachment attachment : of(owner)) {
					applying.add(new Applying(DamContent.relativePath(owner), owner == file ? "file" : "folder",
							attachment.name(), attachment.type(), attachment.size(),
							withText ? textOf(existing(owner, attachment.name())) : null));
				}
			}
			return applying;
		});
	}

	/** The attachments of a file or folder, in name order. */
	static List<Attachment> of(Node file) throws RepositoryException {
		List<Attachment> attachments = new ArrayList<>();
		if (file.hasNode(CONTAINER)) {
			NodeIterator nodes = file.getNode(CONTAINER).getNodes();
			while (nodes.hasNext()) {
				Node node = nodes.nextNode();
				attachments.add(new Attachment(node.getName(), Attachment.typeOf(node.getName()),
						node.getProperty("dam:size").getLong()));
			}
		}
		attachments.sort(Comparator.comparing(Attachment::name, String.CASE_INSENSITIVE_ORDER)
				.thenComparing(Attachment::name));
		return attachments;
	}

	String read(Owner owner, String name) throws RepositoryException {
		return content.inSession(session -> textOf(existing(owner.in(session, Permission.VIEW), name)));
	}

	private static String textOf(Node attachment) throws RepositoryException {
		return attachment.getProperty("dam:text").getString();
	}

	/** Creates an attachment or, unless it may only be created, replaces its text. */
	void save(Owner owner, String name, byte[] bytes, boolean onlyCreate) throws RepositoryException {
		DamContent.requireValidName("attachment", name);
		if (bytes.length > MAX_BYTES) {
			throw DamException.tooLarge("An attachment can be at most " + MAX_BYTES / 1024 + " KB");
		}
		String text = decoded(bytes);
		if ("application/json".equals(Attachment.typeOf(name))) {
			requireJson(name, text);
		}
		content.inSession(session -> content.change(session, current -> {
			Node container = containerOf(changeable(owner, current));
			boolean exists = container.hasNode(name);
			if (exists && onlyCreate) {
				throw DamException.duplicate("An attachment with that name already exists");
			}
			if (!exists && container.getNodes().getSize() >= MAX_ATTACHMENTS) {
				throw DamException.invalid("There can be at most " + MAX_ATTACHMENTS + " attachments");
			}
			Node attachment = exists ? container.getNode(name) : container.addNode(name, "dam:attachment");
			attachment.setProperty("dam:name", name);
			attachment.setProperty("dam:text", text);
			attachment.setProperty("dam:size", bytes.length);
			return null;
		}));
	}

	void delete(Owner owner, String name) throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			Node attachment = existing(changeable(owner, current), name);
			Node container = attachment.getParent();
			attachment.remove();
			// Or a folder without anything in it would not count as empty.
			if (!container.hasNodes()) {
				container.remove();
			}
			return null;
		}));
	}

	/** The file or folder, to change what is attached to it. The caller saves. */
	private static Node changeable(Owner owner, Session session) throws RepositoryException {
		Node node = owner.in(session, Permission.ATTACH);
		DamContent.requireFree(node);
		if (node.isNodeType("nt:file")) {
			Who.changed(node);
		}
		return node;
	}

	/** Where the attachments of a file or folder are kept, created if there are none yet. */
	private static Node containerOf(Node owner) throws RepositoryException {
		owner.addMixin("dam:attachable");
		return owner.hasNode(CONTAINER) ? owner.getNode(CONTAINER) : owner.addNode(CONTAINER, "dam:attachments");
	}

	/**
	 * Moves the attachments of one folder to another. One whose name is taken gets a number. There can be more
	 * than usual afterwards, as none may be lost. The caller saves.
	 */
	static void moveAll(Node from, Node to) throws RepositoryException {
		if (!from.hasNode(CONTAINER)) {
			return;
		}
		DamContent.requireFree(to);
		Node target = containerOf(to);
		for (Attachment attachment : of(from)) {
			String name = FreeName.forFile(attachment.name(), target::hasNode);
			String path = target.getPath() + "/" + name;
			from.getSession().move(existing(from, attachment.name()).getPath(), path);
			from.getSession().getNode(path).setProperty("dam:name", name);
		}
		from.getNode(CONTAINER).remove();
	}

	static boolean isContainer(Node node) throws RepositoryException {
		return CONTAINER.equals(node.getName());
	}

	private static Node existing(Node file, String name) throws RepositoryException {
		DamContent.requireValidName("attachment", name);
		if (!file.hasNode(CONTAINER) || !file.getNode(CONTAINER).hasNode(name)) {
			throw DamException.notFound("Attachment not found");
		}
		return file.getNode(CONTAINER).getNode(name);
	}

	/** Refuses bytes that are not text, instead of quietly replacing them. */
	private static String decoded(byte[] bytes) {
		try {
			return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
		}
		catch (CharacterCodingException exception) {
			throw DamException.invalid("An attachment must be text in UTF-8");
		}
	}

	private static void requireJson(String name, String text) {
		try {
			if (!JSON.readTree(text).isMissingNode()) {
				return;
			}
		}
		catch (JacksonException exception) {
			var location = exception.getLocation();
			if (location != null && location.getLineNr() > 0) {
				throw DamException.invalid("\"" + name + "\" is not valid JSON. Look at line " + location.getLineNr());
			}
		}
		throw DamException.invalid("\"" + name + "\" is not valid JSON");
	}
}
