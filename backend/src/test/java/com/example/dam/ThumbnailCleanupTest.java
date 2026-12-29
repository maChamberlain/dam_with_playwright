package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.context.request.RequestContextHolder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/** Stored thumbnails cannot be seen through the API. The rest of the trash is tested in e2e/tests/api. */
@SpringBootTest
class ThumbnailCleanupTest {

	@Autowired
	DamContent content;

	@Autowired
	AssetService assets;

	@Autowired
	FolderService folders;

	@Autowired
	TrashService trash;

	private final String name = "cleanup-" + UUID.randomUUID();

	private final String folder = "/" + name;

	private String contentId;

	@BeforeEach
	void uploadAnImageWithAThumbnail() throws Exception {
		// Spring's tests pretend that there is a request, and one without an account may do nothing.
		RequestContextHolder.resetRequestAttributes();
		folders.create("/", name);
		var bytes = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB), "png", bytes);
		assets.upload(folder, new MockMultipartFile("file", "a.png", "image/png", bytes.toByteArray()));
		await().atMost(Duration.ofSeconds(10))
				.until(() -> assets.list(folder, false, 0, 1).items().getFirst().thumbnail().equals("ready"));
		// The identifier under which the thumbnail is stored.
		contentId = content.inSession(
				session -> DamContent.file(session, folder + "/a.png", Permission.VIEW).getNode("jcr:content").getIdentifier());
		assertThat(hasThumbnail()).isTrue();
	}

	private boolean hasThumbnail() throws Exception {
		return content.inSession(session -> session.nodeExists("/var/dam/thumbnails/" + contentId));
	}

	private String trashedAs(String path) throws Exception {
		return trash.list().stream().filter(item -> item.path().equals(path)).findFirst().orElseThrow().id();
	}

	@Test
	void aFileKeepsItsStoredThumbnailUntilItIsDeletedForGood() throws Exception {
		assets.delete(folder + "/a.png");
		assertThat(hasThumbnail()).isTrue();

		trash.delete(trashedAs(folder + "/a.png"));

		assertThat(hasThumbnail()).isFalse();
	}

	@Test
	void aFolderKeepsTheStoredThumbnailsInsideItUntilTheTrashIsEmptied() throws Exception {
		folders.create("/", name + "-outer");
		folders.move(folder, new Destination(folder + "-outer", "inner"));
		folders.delete(folder + "-outer", true);
		assertThat(hasThumbnail()).isTrue();

		trash.empty();

		assertThat(hasThumbnail()).isFalse();
	}
}
