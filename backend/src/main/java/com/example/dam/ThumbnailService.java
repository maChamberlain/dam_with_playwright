package com.example.dam;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import jakarta.annotation.PreDestroy;

import org.apache.jackrabbit.commons.JcrUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Makes small copies of images in the background. Each one, with its status, is kept outside the
 * asset tree under the identifier of the file's content node.
 */
@Service
class ThumbnailService {

	private static final String ROOT = "/var/dam/thumbnails";

	private static final int MAX_SIDE = 480;

	/** Decoding needs about four bytes a pixel, so this allows for 160 MB. */
	private static final long MAX_PIXELS = 40_000_000;

	/** The formats Java can decode. */
	private static final Set<String> TYPES = Set.of("image/png", "image/jpeg", "image/gif", "image/bmp");

	private static final Logger log = LoggerFactory.getLogger(ThumbnailService.class);

	private final DamContent content;

	/** One at a time, so decoding large images cannot use up the memory or starve requests. */
	private final ExecutorService worker = Executors.newSingleThreadExecutor();

	ThumbnailService(DamContent content) throws RepositoryException {
		this.content = content;
		content.inSession(session -> {
			Node root = JcrUtils.getOrCreateByPath(ROOT, "nt:unstructured", session);
			session.save();
			// Pick up any work that was still waiting when the server last stopped, and make those again that
			// have another size. The old ones are shown until then.
			NodeIterator thumbnails = root.getNodes();
			while (thumbnails.hasNext()) {
				Node thumbnail = thumbnails.nextNode();
				String status = thumbnail.getProperty("status").getString();
				if ("pending".equals(status) || "ready".equals(status) && !hasCurrentSize(thumbnail)) {
					submit(thumbnail.getName());
				}
			}
			return null;
		});
	}

	private static boolean hasCurrentSize(Node thumbnail) throws RepositoryException {
		return thumbnail.hasProperty("maxSide") && thumbnail.getProperty("maxSide").getLong() == MAX_SIDE;
	}

	/** Notes that a new file needs a thumbnail. The caller saves, together with the file. */
	void register(Node resource, String mimeType) throws RepositoryException {
		if (TYPES.contains(mimeType)) {
			resource.getSession().getNode(ROOT).addNode(resource.getIdentifier()).setProperty("status", "pending");
		}
	}

	/** Starts again for a file whose contents were replaced. The caller saves, together with the file. */
	void registerAgain(Node resource, String mimeType) throws RepositoryException {
		remove(resource);
		register(resource, mimeType);
	}

	/** Call once the file is saved. */
	void generateLater(Node resource) throws RepositoryException {
		if (!"none".equals(status(resource))) {
			submit(resource.getIdentifier());
		}
	}

	String status(Node resource) throws RepositoryException {
		String path = pathFor(resource.getIdentifier());
		Session session = resource.getSession();
		return session.nodeExists(path) ? session.getNode(path).getProperty("status").getString() : "none";
	}

	/**
	 * Forgets the thumbnail of a file, or of every file in a folder. The caller saves, together with
	 * removing the file or folder.
	 */
	void removeAll(Node node) throws RepositoryException {
		if (node.isNodeType("nt:file")) {
			remove(node.getNode("jcr:content"));
			return;
		}
		NodeIterator children = node.getNodes();
		while (children.hasNext()) {
			removeAll(children.nextNode());
		}
	}

	private void remove(Node resource) throws RepositoryException {
		String path = pathFor(resource.getIdentifier());
		if (resource.getSession().nodeExists(path)) {
			resource.getSession().getNode(path).remove();
		}
	}

	/** The PNG thumbnail of the file whose content node is given. */
	byte[] read(Node resource) throws RepositoryException, IOException {
		if (!"ready".equals(status(resource))) {
			throw DamException.notFound("Thumbnail not found");
		}
		Node thumbnail = resource.getSession().getNode(pathFor(resource.getIdentifier()));
		try (InputStream stream = thumbnail.getProperty("data").getBinary().getStream()) {
			return stream.readAllBytes();
		}
	}

	private static String pathFor(String contentId) {
		return ROOT + "/" + contentId;
	}

	private void submit(String contentId) {
		worker.execute(() -> {
			// The app is stopping. What is left waits for the next start.
			if (worker.isShutdown()) {
				return;
			}
			try {
				generate(contentId);
			}
			catch (RepositoryException exception) {
				log.warn("Could not make a thumbnail for {}", contentId, exception);
			}
		});
	}

	private void generate(String contentId) throws RepositoryException {
		content.inSession(session -> {
			// The file may have been deleted while it waited its turn.
			if (!session.nodeExists(pathFor(contentId))) {
				return null;
			}
			Node thumbnail = session.getNode(pathFor(contentId));
			try (InputStream stream = session.getNodeByIdentifier(contentId).getProperty("jcr:data").getBinary()
					.getStream()) {
				byte[] png = scaledPng(decode(stream));
				thumbnail.setProperty("data",
						session.getValueFactory().createBinary(new ByteArrayInputStream(png)));
				thumbnail.setProperty("maxSide", MAX_SIDE);
				thumbnail.setProperty("status", "ready");
			}
			// The decoders also throw unchecked exceptions for damaged files.
			catch (IOException | RuntimeException exception) {
				log.warn("Could not make a thumbnail for {}", contentId, exception);
				thumbnail.setProperty("status", "failed");
			}
			session.save();
			return null;
		});
	}

	/** Checks the size in the image's header before decoding any pixels. */
	private static BufferedImage decode(InputStream stream) throws IOException {
		try (ImageInputStream input = ImageIO.createImageInputStream(stream)) {
			Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
			if (!readers.hasNext()) {
				throw new IOException("Not an image");
			}
			ImageReader reader = readers.next();
			try {
				reader.setInput(input);
				if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) {
					throw new IOException("The image has too many pixels");
				}
				return reader.read(0);
			}
			finally {
				reader.dispose();
			}
		}
	}

	private static byte[] scaledPng(BufferedImage source) throws IOException {
		double scale = Math.min(1, (double) MAX_SIDE / Math.max(source.getWidth(), source.getHeight()));
		int width = Math.max(1, (int) Math.round(source.getWidth() * scale));
		int height = Math.max(1, (int) Math.round(source.getHeight() * scale));
		BufferedImage target = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
		Graphics2D graphics = target.createGraphics();
		graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
		graphics.drawImage(source, 0, 0, width, height, null);
		graphics.dispose();
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		ImageIO.write(target, "png", bytes);
		return bytes.toByteArray();
	}

	@PreDestroy
	void stop() throws InterruptedException {
		worker.shutdown();
		if (!worker.awaitTermination(10, TimeUnit.SECONDS)) {
			worker.shutdownNow();
		}
	}
}
