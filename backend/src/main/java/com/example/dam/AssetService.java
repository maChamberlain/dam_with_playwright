package com.example.dam;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.PropertyType;
import javax.jcr.RepositoryException;
import javax.jcr.Value;

import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
class AssetService {

	private static final int MAX_PAGE_SIZE = 100;

	private final DamContent content;

	private final ThumbnailService thumbnails;

	private final TrashService trash;

	AssetService(DamContent content, ThumbnailService thumbnails, TrashService trash) {
		this.content = content;
		this.thumbnails = thumbnails;
		this.trash = trash;
	}

	/**
	 * Sends a file's bytes. It is offered as a download, unless it was asked to be viewed and really
	 * is an image.
	 */
	void send(String path, boolean view, HttpServletResponse response) throws RepositoryException, IOException {
		content.<Void, IOException>inSession(session -> {
			Node file = DamContent.file(session, path, Permission.VIEW);
			Binary binary = file.getNode("jcr:content").getProperty("jcr:data").getBinary();
			Optional<String> viewable = Optional.empty();
			if (view) {
				try (InputStream stream = binary.getStream()) {
					viewable = AssetContent.viewableType(stream);
				}
			}
			ContentDisposition disposition = (viewable.isPresent() ? ContentDisposition.inline()
					: ContentDisposition.attachment()).filename(file.getName(), StandardCharsets.UTF_8).build();
			response.setContentType(viewable.orElse(MediaType.APPLICATION_OCTET_STREAM_VALUE));
			response.setContentLengthLong(binary.getSize());
			response.setHeader(HttpHeaders.CONTENT_DISPOSITION, disposition.toString());
			response.setHeader("X-Content-Type-Options", "nosniff");
			// Copied straight across, so a large file is never held in memory.
			try (InputStream stream = binary.getStream()) {
				stream.transferTo(response.getOutputStream());
			}
			return null;
		});
	}

	byte[] thumbnail(String path) throws RepositoryException, IOException {
		return content.<byte[], IOException>inSession(
				session -> thumbnails.read(DamContent.file(session, path, Permission.VIEW).getNode("jcr:content")));
	}

	Asset get(String path) throws RepositoryException {
		return content.inSession(session -> toAsset(DamContent.file(session, path, Permission.VIEW)));
	}

	Asset describe(String path, Metadata metadata) throws RepositoryException {
		Metadata cleaned = metadata.cleaned();
		return content.inSession(session -> content.change(session, current -> {
			Node file = DamContent.file(current, path, Permission.EDIT);
			DamContent.requireFree(file);
			file.addMixin("dam:described");
			file.setProperty("dam:title", cleaned.title());
			file.setProperty("dam:description", cleaned.description());
			file.setProperty("dam:tags", cleaned.tags().toArray(String[]::new), PropertyType.STRING);
			Who.changed(file);
			return toAsset(file);
		}));
	}

	Asset move(String path, Destination destination) throws RepositoryException {
		return content.inSession(session -> content.change(session, current -> {
			Node file = DamContent.file(current, path, Permission.EDIT);
			Node moved = DamContent.move(file, destination);
			Who.changed(moved);
			return toAsset(moved);
		}));
	}

	/** Moves a file to the trash. */
	void delete(String path) throws RepositoryException {
		content.inSession(session -> content.change(session, current -> {
			trash.add(DamContent.file(current, path, Permission.EDIT));
			return null;
		}));
	}

	/**
	 * A page of the files, in any folder, that the text finds. Those whose name, title or tag contains
	 * it come first, in name order, then those with an attachment that has its words, best first.
	 * Folders with such an attachment are apart, also best first.
	 */
	SearchPage search(String text, int offset, int limit) throws RepositoryException {
		requireValidPage(offset, limit);
		if (text.isBlank()) {
			throw DamException.invalid("Enter something to search for");
		}
		return content.inSession(session -> {
			List<Node> files = new ArrayList<>();
			for (Node file : DamContent.search(session, text.strip())) {
				if (Access.canView(file)) {
					files.add(file);
				}
			}
			sort(files);
			Map<String, List<String>> foundIn = DamContent.searchAttachments(session, text);
			Set<String> listed = files.stream().map(AssetService::pathOf).collect(Collectors.toSet());
			List<SearchPage.FoundFolder> folders = new ArrayList<>();
			for (String path : foundIn.keySet()) {
				Node owner = session.getNode(path);
				if (!Access.canView(owner)) {
					continue;
				}
				if (owner.isNodeType("nt:folder")) {
					String relative = DamContent.relativePath(owner);
					folders.add(new SearchPage.FoundFolder("/".equals(relative) ? "All assets" : owner.getName(),
							relative, foundIn.get(path)));
				}
				else if (!listed.contains(path)) {
					files.add(owner);
				}
			}
			AssetPage page = page(files, foundIn, offset, limit);
			return new SearchPage(page.items(), page.total(), offset, limit, folders);
		});
	}

	/** A page of the files in a folder and, if recursive, in every folder inside it, in name order. */
	AssetPage list(String folder, boolean recursive, int offset, int limit) throws RepositoryException {
		requireValidPage(offset, limit);
		return content.inSession(session -> {
			// Reads every child to sort and count them. Use an indexed query if folders grow large.
			List<Node> files = new ArrayList<>();
			addFiles(DamContent.folderToPass(session, folder), recursive, files);
			sort(files);
			return page(files, Map.of(), offset, limit);
		});
	}

	private static void addFiles(Node folder, boolean recursive, List<Node> files) throws RepositoryException {
		NodeIterator children = folder.getNodes();
		while (children.hasNext()) {
			Node child = children.nextNode();
			if (child.isNodeType("nt:file")) {
				if (Access.canView(child)) {
					files.add(child);
				}
			}
			else if (recursive && child.isNodeType("nt:folder")) {
				addFiles(child, true, files);
			}
		}
	}

	private static void requireValidPage(int offset, int limit) {
		if (offset < 0 || limit < 1 || limit > MAX_PAGE_SIZE) {
			throw DamException.invalid("offset cannot be negative and limit must be from 1 to " + MAX_PAGE_SIZE);
		}
	}

	/** By name. Files with the same name are in path order. */
	private static void sort(List<Node> files) {
		files.sort(Comparator.comparing(AssetService::nameOf, String.CASE_INSENSITIVE_ORDER)
				.thenComparing(AssetService::nameOf)
				.thenComparing(AssetService::pathOf));
	}

	/** Part of the files. */
	private AssetPage page(List<Node> files, Map<String, List<String>> foundIn, int offset, int limit)
			throws RepositoryException {
		int from = Math.min(offset, files.size());
		List<Asset> items = new ArrayList<>();
		for (Node file : files.subList(from, Math.min(from + limit, files.size()))) {
			items.add(toAsset(file).withFoundIn(foundIn.getOrDefault(file.getPath(), List.of())));
		}
		return new AssetPage(items, files.size(), offset, limit);
	}

	private static String pathOf(Node node) {
		try {
			return node.getPath();
		}
		catch (RepositoryException exception) {
			throw new IllegalStateException(exception);
		}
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
				textOf(file, "dam:description"), tagsOf(file), modified(file), AttachmentService.of(file), List.of(),
				DamContent.protectedBy(file), Who.uploadedBy(file), Who.changedBy(file), Who.changedAt(file),
				Access.allowed(file));
	}

	private static Instant modified(Node file) throws RepositoryException {
		Node resource = file.getNode("jcr:content");
		return (resource.hasProperty("jcr:lastModified") ? resource.getProperty("jcr:lastModified")
				: file.getProperty("jcr:created")).getDate().toInstant();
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

	/** Replaces the bytes of a file, and makes its thumbnail again. */
	Asset replace(String path, MultipartFile upload) throws RepositoryException, IOException {
		return content.<Asset, IOException>inSession(session -> {
			// Checked before storing the bytes too, which would otherwise be kept for nothing.
			DamContent.requireFree(DamContent.file(session, path, Permission.EDIT));
			// Stored before taking the lock, so a large upload does not hold up other writes.
			Binary binary;
			try (InputStream stream = upload.getInputStream()) {
				binary = session.getValueFactory().createBinary(stream);
			}
			Node resource = content.change(session, current -> {
				Node target = DamContent.file(current, path, Permission.EDIT);
				DamContent.requireFree(target);
				Node changed = target.getNode("jcr:content");
				String type = upload.getContentType();
				// The generic type says nothing, so what is known about the file is better.
				if (type == null || MediaType.APPLICATION_OCTET_STREAM_VALUE.equals(type)) {
					type = changed.getProperty("jcr:mimeType").getString();
				}
				changed.setProperty("jcr:data", binary);
				changed.setProperty("jcr:mimeType", type);
				changed.setProperty("jcr:lastModified", Calendar.getInstance());
				thumbnails.registerAgain(changed, type);
				Who.changed(target);
				return changed;
			});
			// Read before starting the work, so the response does not depend on how fast it is.
			Asset asset = toAsset(resource.getParent());
			thumbnails.generateLater(resource);
			return asset;
		});
	}

	Asset upload(String folder, MultipartFile file) throws RepositoryException, IOException {
		String name = file.getOriginalFilename();
		DamContent.requireValidName("file", name);
		String mimeType = Objects.requireNonNullElse(file.getContentType(), MediaType.APPLICATION_OCTET_STREAM_VALUE);
		return content.<Asset, IOException>inSession(session -> {
			// Checked before storing the bytes too, which would otherwise be kept for nothing.
			DamContent.requireFree(DamContent.folder(session, folder, Permission.EDIT));
			// Stored before taking the lock, so a large upload does not hold up other writes.
			Binary binary;
			try (InputStream stream = file.getInputStream()) {
				binary = session.getValueFactory().createBinary(stream);
			}
			Node node = content.addFile(session, folder, name, (parent, free) -> {
				Node added = parent.addNode(free, "nt:file");
				Node resource = added.addNode("jcr:content", "nt:resource");
				resource.setProperty("jcr:data", binary);
				resource.setProperty("jcr:mimeType", mimeType);
				thumbnails.register(resource, mimeType);
				Who.uploaded(added);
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
