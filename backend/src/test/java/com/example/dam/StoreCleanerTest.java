package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Random;
import java.util.stream.Stream;

import javax.imageio.ImageIO;

import org.apache.jackrabbit.oak.segment.file.FileStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.mock.web.MockMultipartFile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/** What is on disk cannot be seen through the API. */
class StoreCleanerTest {

	private static final int SIZE = 100_000;

	@TempDir
	Path directory;

	private final Random random = new Random(1);

	private byte[] kept;

	private byte[] trashed;

	private ConfigurableApplicationContext start(String... settings) {
		return new SpringApplicationBuilder(DamApplication.class)
				.web(WebApplicationType.NONE)
				.run(Stream.concat(Stream.of("--dam.repository.dir=" + directory), Stream.of(settings))
						.toArray(String[]::new));
	}

	private MockMultipartFile file(String name, byte[] bytes) {
		return new MockMultipartFile("file", name, "application/x-test", bytes);
	}

	private byte[] bytes() {
		byte[] bytes = new byte[SIZE];
		random.nextBytes(bytes);
		return bytes;
	}

	private long used() throws IOException {
		try (var files = Files.walk(directory)) {
			return files.filter(Files::isRegularFile).mapToLong(file -> file.toFile().length()).sum();
		}
	}

	/** Replaces the contents of a file, which leaves the old ones behind. */
	private byte[] replace(AssetService assets, String path) throws Exception {
		byte[] latest = null;
		for (int time = 0; time < 10; time++) {
			latest = bytes();
			assets.replace(path, file("new", latest));
		}
		return latest;
	}

	@BeforeEach
	void aStoreWithMuchLeftBehind() throws Exception {
		try (var app = start()) {
			AssetService assets = app.getBean(AssetService.class);
			assets.upload("/", file("kept.bin", bytes()));
			assets.describe("/kept.bin", new Metadata("Kept", "still here", List.of("one")));
			for (int time = 0; time < 10; time++) {
				app.getBean(AttachmentService.class).save(AttachmentService.file("/kept.bin"), "rules.md", ("friendly " + time).getBytes(), false);
			}
			kept = replace(assets, "/kept.bin");

			for (int number = 0; number < 5; number++) {
				assets.upload("/", file("gone.bin", bytes()));
				assets.delete("/gone.bin");
			}
			app.getBean(TrashService.class).empty();

			trashed = bytes();
			assets.upload("/", file("trashed.bin", trashed));
			assets.delete("/trashed.bin");

			var png = new ByteArrayOutputStream();
			ImageIO.write(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB), "png", png);
			assets.upload("/", new MockMultipartFile("file", "photo.png", "image/png", png.toByteArray()));
			await().atMost(Duration.ofSeconds(10)).until(() -> assets.get("/photo.png").thumbnail().equals("ready"));
		}
	}

	private byte[] read(ConfigurableApplicationContext app, String path) throws Exception {
		return app.getBean(DamContent.class).<byte[], IOException>inSession(session -> {
			try (var stream = DamContent.file(session, path, Permission.VIEW).getNode("jcr:content").getProperty("jcr:data").getBinary()
					.getStream()) {
				return stream.readAllBytes();
			}
		});
	}

	private void requireEverythingThere(ConfigurableApplicationContext app) throws Exception {
		AssetService assets = app.getBean(AssetService.class);
		assertThat(read(app, "/kept.bin")).isEqualTo(kept);
		assertThat(assets.get("/kept.bin").title()).isEqualTo("Kept");
		assertThat(app.getBean(AttachmentService.class).read(AttachmentService.file("/kept.bin"), "rules.md")).isEqualTo("friendly 9");
		assertThat(assets.search("friendly", 0, 10).items()).extracting(Asset::name).containsExactly("kept.bin");
		assertThat(assets.thumbnail("/photo.png")).isNotEmpty();
	}

	@Test
	void givesSpaceBackAtStartupAndKeepsEverythingInUse() throws Exception {
		long before = used();

		try (var app = start()) {
			requireEverythingThere(app);
		}

		// 15 old contents of 100 KB are gone, and two that are in use are not.
		assertThat(before - used()).isGreaterThan(15 * SIZE);
		try (var app = start()) {
			requireEverythingThere(app);
			TrashService trash = app.getBean(TrashService.class);
			trash.restore(trash.list().getFirst().id(), null);
			assertThat(read(app, "/trashed.bin")).isEqualTo(trashed);
			// The store and its index can still be written to.
			app.getBean(AttachmentService.class).save(AttachmentService.file("/trashed.bin"), "a.md", "afterwards".getBytes(), false);
			assertThat(app.getBean(AssetService.class).search("afterwards", 0, 10).total()).isEqualTo(1);
		}
	}

	@Test
	void runsAtMostOnceADay() throws Exception {
		try (var app = start()) {
			kept = replace(app.getBean(AssetService.class), "/kept.bin");
		}
		long before = used();

		start().close();
		assertThat(before - used()).isLessThan(SIZE);

		Path last = directory.resolve("last-clean-up.txt");
		Files.writeString(last, Instant.now().minus(Duration.ofHours(25)).toString());
		start().close();
		assertThat(before - used()).isGreaterThan(8 * SIZE);
	}

	@Test
	void removesNothingAndStillStartsWhenCompactingFails() throws Exception {
		long before = used();

		new StoreCleaner(directory.toFile()) {
			@Override
			boolean compact(FileStore segments) {
				return false;
			}
		}.cleanIfDue();

		assertThat(before - used()).isLessThan(SIZE);
		assertThat(directory.resolve("last-clean-up.txt")).doesNotExist();
		try (var app = start("--dam.cleanup.enabled=false")) {
			requireEverythingThere(app);
		}
	}

	@Test
	void canBeTurnedOff() throws Exception {
		long before = used();

		start("--dam.cleanup.enabled=false").close();

		assertThat(before - used()).isLessThan(SIZE);
		assertThat(directory.resolve("last-clean-up.txt")).doesNotExist();
	}
}
