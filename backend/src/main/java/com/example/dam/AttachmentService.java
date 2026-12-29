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

import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Text documents that belong to a file. They are kept under its node, so they go wherever it goes.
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

	List<Attachment> list(String path) throws RepositoryException {
		return content.inSession(session -> of(DamContent.file(session, path)));
	}

	/** The attachments of a file, in name order. */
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

	String read(String path, String name) throws RepositoryException {
		return content.inSession(
				session -> existing(DamContent.file(session, path), name).getProperty("dam:text").getString());
	}

	/** Creates an attachment or, unless it may only be created, replaces its text. */
	void save(String path, String name, byte[] bytes, boolean onlyCreate) throws RepositoryException {
		DamContent.requireValidName("attachment", name);
		if (bytes.length > MAX_BYTES) {
			throw DamException.tooLarge("An attachment can be at most " + MAX_BYTES / 1024 + " KB");
		}
		String text = decoded(bytes);
		if ("application/json".equals(Attachment.typeOf(name))) {
			requireJson(name, text);
		}
		content.inSession(session -> content.change(session, current -> {
			Node file = DamContent.file(current, path);
			file.addMixin("dam:attachable");
			Node container = file.hasNode(CONTAINER) ? file.getNode(CONTAINER)
					: file.addNode(CONTAINER, "dam:attachments");
			boolean exists = container.hasNode(name);
			if (exists && onlyCreate) {
				throw DamException.duplicate("An attachment with that name already exists");
			}
			if (!exists && container.getNodes().getSize() >= MAX_ATTACHMENTS) {
				throw DamException.invalid("A file can have at most " + MAX_ATTACHMENTS + " attachments");
			}
			Node attachment = exists ? container.getNode(name) : container.addNode(name, "dam:attachment");
			attachment.setProperty("dam:name", name);
			attachment.setProperty("dam:text", text);
			attachment.setProperty("dam:size", bytes.length);
			return null;
		}));
	}

	void delete(String path, String name) throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			existing(DamContent.file(current, path), name).remove();
			return null;
		}));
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
