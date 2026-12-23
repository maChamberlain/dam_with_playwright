package com.example.dam;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.PropertyType;
import javax.jcr.RepositoryException;
import javax.jcr.Value;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
class AssetService {

	private static final int MAX_PAGE_SIZE = 100;

	private final DamContent content;

	private final ThumbnailService thumbnails;

	AssetService(DamContent content, ThumbnailService thumbnails) {
		this.content = content;
		this.thumbnails = thumbnails;
	}

	byte[] thumbnail(String path) throws RepositoryException, IOException {
		return content.<byte[], IOException>inSession(
				session -> thumbnails.read(DamContent.file(session, path).getNode("jcr:content")));
	}

	Asset describe(String path, Metadata metadata) throws RepositoryException {
		Metadata cleaned = metadata.cleaned();
		return content.inSession(session -> content.change(session, current -> {
			Node file = DamContent.file(current, path);
			file.addMixin("dam:described");
			file.setProperty("dam:title", cleaned.title());
			file.setProperty("dam:description", cleaned.description());
			file.setProperty("dam:tags", cleaned.tags().toArray(String[]::new), PropertyType.STRING);
			return toAsset(file);
		}));
	}

	void delete(String path) throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			Node file = DamContent.file(current, path);
			thumbnails.remove(file.getNode("jcr:content"));
			file.remove();
			return null;
		}));
	}

	/** A page of a folder's files in name order. */
	AssetPage list(String folder, int offset, int limit) throws RepositoryException {
		if (offset < 0 || limit < 1 || limit > MAX_PAGE_SIZE) {
			throw DamException.invalid("offset cannot be negative and limit must be from 1 to " + MAX_PAGE_SIZE);
		}
		return content.inSession(session -> {
			// Reads every child to sort and count them. Use an indexed query if folders grow large.
			List<Node> files = new ArrayList<>();
			NodeIterator children = DamContent.folder(session, folder).getNodes();
			while (children.hasNext()) {
				Node child = children.nextNode();
				if (child.isNodeType("nt:file")) {
					files.add(child);
				}
			}
			files.sort(Comparator.comparing(AssetService::nameOf, String.CASE_INSENSITIVE_ORDER)
					.thenComparing(AssetService::nameOf));
			int from = Math.min(offset, files.size());
			List<Asset> items = new ArrayList<>();
			for (Node file : files.subList(from, Math.min(from + limit, files.size()))) {
				items.add(toAsset(file));
			}
			return new AssetPage(items, files.size(), offset, limit);
		});
	}

	private static String nameOf(Node node) {
		try {
			return node.getName();
		}
		catch (RepositoryException exception) {
			throw new IllegalStateException(exception);
		}
	}

	private Asset toAsset(Node file) throws RepositoryException {
		Node resource = file.getNode("jcr:content");
		return new Asset(file.getName(), DamContent.relativePath(file), resource.getProperty("jcr:mimeType").getString(),
				resource.getProperty("jcr:data").getLength(), thumbnails.status(resource), textOf(file, "dam:title"),
				textOf(file, "dam:description"), tagsOf(file));
	}

	private static String textOf(Node file, String property) throws RepositoryException {
		return file.hasProperty(property) ? file.getProperty(property).getString() : "";
	}

	private static List<String> tagsOf(Node file) throws RepositoryException {
		List<String> tags = new ArrayList<>();
		if (file.hasProperty("dam:tags")) {
			for (Value tag : file.getProperty("dam:tags").getValues()) {
				tags.add(tag.getString());
			}
		}
		return tags;
	}

	Asset upload(String folder, MultipartFile file) throws RepositoryException, IOException {
		String name = file.getOriginalFilename();
		DamContent.requireValidName("file", name);
		String mimeType = Objects.requireNonNullElse(file.getContentType(), MediaType.APPLICATION_OCTET_STREAM_VALUE);
		return content.<Asset, IOException>inSession(session -> {
			// Stored before taking the lock, so a large upload does not hold up other writes.
			Binary binary;
			try (InputStream stream = file.getInputStream()) {
				binary = session.getValueFactory().createBinary(stream);
			}
			Node node = content.addChild(session, folder, name, parent -> {
				Node added = parent.addNode(name, "nt:file");
				Node resource = added.addNode("jcr:content", "nt:resource");
				resource.setProperty("jcr:data", binary);
				resource.setProperty("jcr:mimeType", mimeType);
				thumbnails.register(resource, mimeType);
				return added;
			});
			Node resource = node.getNode("jcr:content");
			// Read before starting the work, so the response does not depend on how fast it is.
			Asset asset = toAsset(node);
			thumbnails.generateLater(resource);
			return asset;
		});
	}
}
