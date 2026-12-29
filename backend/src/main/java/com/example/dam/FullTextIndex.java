package com.example.dam;

import javax.jcr.Node;
import javax.jcr.PropertyType;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

/**
 * Defines the index of the names and text of attachments. It is not marked as async, so Oak updates
 * it as part of each save, and a search finds an attachment at once.
 */
final class FullTextIndex {

	private static final String NAME = "attachmentText";

	private FullTextIndex() {
	}

	/** Oak fills a new index with what is already stored. The caller saves. */
	static void define(Session session) throws RepositoryException {
		Node indexes = session.getNode("/oak:index");
		if (indexes.hasNode(NAME)) {
			return;
		}
		Node index = indexes.addNode(NAME, "oak:QueryIndexDefinition");
		index.setProperty("type", "lucene");
		index.setProperty("compatVersion", 2);
		index.setProperty("evaluatePathRestrictions", true);
		index.setProperty("includedPaths", new String[] { DamContent.ROOT });
		// By default only the first 10,000 words are indexed. An attachment cannot have this many.
		index.setProperty("maxFieldLength", AttachmentService.MAX_BYTES);
		Node properties = index.addNode("indexRules", "nt:unstructured")
				.addNode("dam:attachment", "nt:unstructured")
				.addNode("properties", "nt:unstructured");
		for (String property : new String[] { "dam:name", "dam:text" }) {
			Node definition = properties.addNode(property.substring("dam:".length()), "nt:unstructured");
			definition.setProperty("name", property, PropertyType.STRING);
			definition.setProperty("analyzed", true);
			definition.setProperty("nodeScopeIndex", true);
		}
	}
}
