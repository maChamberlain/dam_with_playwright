package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;

import javax.jcr.Repository;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.mock.web.MockMultipartFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

class PersistenceTest {

	@TempDir
	Path directory;

	private ConfigurableApplicationContext start() {
		return new SpringApplicationBuilder(DamApplication.class)
				.web(WebApplicationType.NONE)
				.run("--dam.repository.dir=" + directory);
	}

	@Test
	void keepsFoldersAndFilesAcrossARestart() throws Exception {
		// Large enough that Oak puts it in the binary store rather than inline with the node.
		byte[] content = new byte[100_000];
		content[content.length - 1] = 42;

		try (var app = start()) {
			app.getBean(FolderService.class).create("/", "Kept");
			app.getBean(AssetService.class)
					.upload("/Kept", new MockMultipartFile("file", "big.bin", null, content));
			app.getBean(AssetService.class)
					.describe("/Kept/big.bin", new Metadata("Big", null, List.of("kept")));
			app.getBean(AttachmentService.class).save(AttachmentService.file("/Kept/big.bin"), "rules.md", "friendly".getBytes(), false);
		}

		try (var app = start()) {
			Session session = app.getBean(Repository.class)
					.login(new SimpleCredentials("admin", "admin".toCharArray()));
			try (var stream = session.getNode("/content/dam/Kept/big.bin/jcr:content")
					.getProperty("jcr:data").getBinary().getStream()) {
				assertThat(stream.readAllBytes()).isEqualTo(content);
			}
			finally {
				session.logout();
			}
		}

		try (var app = start()) {
			Asset kept = app.getBean(AssetService.class).list("/Kept", false, 0, 1).items().getFirst();
			assertThat(kept.title()).isEqualTo("Big");
			assertThat(kept.tags()).containsExactly("kept");
			assertThat(app.getBean(AssetService.class).search("friend", 0, 1).items().getFirst().foundIn())
					.containsExactly("rules.md");
		}

		try (var binaries = Files.walk(directory.resolve("binaries"))) {
			assertThat(binaries.filter(Files::isRegularFile).mapToLong(file -> file.toFile().length()))
					.contains((long) content.length);
		}
	}

	@Test
	void finishesAThumbnailThatARestartInterrupted() throws Exception {
		var png = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB), "png", png);

		try (var app = start()) {
			AssetService assets = app.getBean(AssetService.class);
			assets.upload("/", new MockMultipartFile("file", "photo.png", "image/png", png.toByteArray()));
			await().until(() -> assets.list("/", false, 0, 1).items().getFirst().thumbnail().equals("ready"));

			// Put it back to how it looks if the server stops before the work is done.
			Session session = app.getBean(Repository.class)
					.login(new SimpleCredentials("admin", "admin".toCharArray()));
			try {
				var id = session.getNode("/content/dam/photo.png/jcr:content").getIdentifier();
				var thumbnail = session.getNode("/var/dam/thumbnails/" + id);
				thumbnail.setProperty("status", "pending");
				thumbnail.getProperty("data").remove();
				session.save();
			}
			finally {
				session.logout();
			}
		}

		try (var app = start()) {
			AssetService assets = app.getBean(AssetService.class);
			await().until(() -> assets.list("/", false, 0, 1).items().getFirst().thumbnail().equals("ready"));
			assertThat(assets.thumbnail("/photo.png")).isNotEmpty();
		}
	}

	@Test
	void makesThumbnailsAgainThatWereMadeInAnotherSize() throws Exception {
		var png = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(1200, 600, BufferedImage.TYPE_INT_RGB), "png", png);
		var small = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(200, 100, BufferedImage.TYPE_INT_RGB), "png", small);

		try (var app = start()) {
			AssetService assets = app.getBean(AssetService.class);
			assets.upload("/", new MockMultipartFile("file", "photo.png", "image/png", png.toByteArray()));
			await().until(() -> assets.get("/photo.png").thumbnail().equals("ready"));

			// Put it back to how earlier versions left it: small, and without its size.
			Session session = app.getBean(Repository.class)
					.login(new SimpleCredentials("admin", "admin".toCharArray()));
			try {
				var id = session.getNode("/content/dam/photo.png/jcr:content").getIdentifier();
				var thumbnail = session.getNode("/var/dam/thumbnails/" + id);
				thumbnail.setProperty("data",
						session.getValueFactory().createBinary(new ByteArrayInputStream(small.toByteArray())));
				if (thumbnail.hasProperty("maxSide")) {
					thumbnail.getProperty("maxSide").remove();
				}
				session.save();
			}
			finally {
				session.logout();
			}
		}

		try (var app = start()) {
			AssetService assets = app.getBean(AssetService.class);
			// The small one is still there until the new one is.
			assertThat(assets.get("/photo.png").thumbnail()).isEqualTo("ready");
			await().until(() -> ImageIO.read(new ByteArrayInputStream(assets.thumbnail("/photo.png"))).getWidth() == 480);
		}
	}

	@Test
	void stopsWithoutMakingAllThumbnailsThatAreWaiting() throws Exception {
		var png = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(6000, 6000, BufferedImage.TYPE_INT_RGB), "png", png);
		var app = start();
		long begin;
		try {
			AssetService assets = app.getBean(AssetService.class);
			for (int number = 0; number < 60; number++) {
				assets.upload("/", new MockMultipartFile("file", number + ".png", "image/png", png.toByteArray()));
			}
		}
		finally {
			begin = System.nanoTime();
			app.close();
		}
		// It would wait ten seconds for them, and then interrupt the one it was at.
		assertThat(Duration.ofNanos(System.nanoTime() - begin)).isLessThan(Duration.ofSeconds(6));
	}
}
