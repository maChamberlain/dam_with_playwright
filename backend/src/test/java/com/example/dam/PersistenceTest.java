package com.example.dam;

import java.nio.file.Files;
import java.nio.file.Path;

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

		try (var binaries = Files.walk(directory.resolve("binaries"))) {
			assertThat(binaries.filter(Files::isRegularFile).mapToLong(file -> file.toFile().length()))
					.contains((long) content.length);
		}
	}
}
