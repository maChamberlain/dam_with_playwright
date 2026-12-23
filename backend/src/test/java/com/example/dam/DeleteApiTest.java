package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.UUID;

import javax.imageio.ImageIO;
import javax.jcr.Repository;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class DeleteApiTest {

	@Autowired
	MockMvc mockMvc;

	@Autowired
	Repository repository;

	private final String folder = "delete-" + UUID.randomUUID();

	@BeforeEach
	void createTheFolder() throws Exception {
		createFolder("/", folder);
	}

	private void createFolder(String parent, String name) throws Exception {
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"%s\", \"name\": \"%s\"}".formatted(parent, name)))
				.andExpect(status().isCreated());
	}

	private void uploadImage(String target, String name) throws Exception {
		var bytes = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB), "png", bytes);
		var file = new MockMultipartFile("file", name, "image/png", bytes.toByteArray());
		mockMvc.perform(multipart("/api/assets").file(file).param("folder", target)).andExpect(status().isCreated());
		await().atMost(Duration.ofSeconds(10))
				.untilAsserted(() -> mockMvc.perform(get("/api/assets").param("folder", target))
						.andExpect(jsonPath("$.items[0].thumbnail").value("ready")));
	}

	/** The identifier under which a file's thumbnail is stored. */
	private String contentId(String path) throws Exception {
		Session session = repository.login(new SimpleCredentials("admin", "admin".toCharArray()));
		try {
			return session.getNode("/content/dam" + path + "/jcr:content").getIdentifier();
		}
		finally {
			session.logout();
		}
	}

	private boolean hasThumbnail(String contentId) throws Exception {
		Session session = repository.login(new SimpleCredentials("admin", "admin".toCharArray()));
		try {
			return session.nodeExists("/var/dam/thumbnails/" + contentId);
		}
		finally {
			session.logout();
		}
	}

	private ResultActions deleteFile(String path) throws Exception {
		return mockMvc.perform(delete("/api/assets").param("path", path));
	}

	private ResultActions deleteFolder(String path) throws Exception {
		return mockMvc.perform(delete("/api/folders").param("path", path));
	}

	@Test
	void deletesAFileWithItsThumbnail() throws Exception {
		uploadImage("/" + folder, "a.png");
		String id = contentId("/" + folder + "/a.png");

		deleteFile("/" + folder + "/a.png").andExpect(status().isNoContent());

		mockMvc.perform(get("/api/assets").param("folder", "/" + folder)).andExpect(jsonPath("$.total").value(0));
		assertThat(hasThumbnail(id)).isFalse();
		// The name is free to use again.
		uploadImage("/" + folder, "a.png");
	}

	@Test
	void deletesAnEmptyFolder() throws Exception {
		deleteFolder("/" + folder).andExpect(status().isNoContent());

		mockMvc.perform(get("/api/assets").param("folder", "/" + folder)).andExpect(status().isNotFound());
	}

	@Test
	void deletesAFolderWithContentsOnlyWhenAskedTo() throws Exception {
		createFolder("/" + folder, "inner");
		uploadImage("/" + folder + "/inner", "a.png");
		String id = contentId("/" + folder + "/inner/a.png");

		deleteFolder("/" + folder)
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.detail").value("The folder is not empty"));
		assertThat(hasThumbnail(id)).isTrue();

		mockMvc.perform(delete("/api/folders").param("path", "/" + folder).param("recursive", "true"))
				.andExpect(status().isNoContent());

		deleteFolder("/" + folder).andExpect(status().isNotFound());
		assertThat(hasThumbnail(id)).isFalse();
	}

	@ParameterizedTest
	@ValueSource(strings = {"/", "", "relative", "/..", "/a/../.."})
	void refusesToDeleteTheRootOrAnythingOutsideIt(String path) throws Exception {
		mockMvc.perform(delete("/api/folders").param("path", path).param("recursive", "true"))
				.andExpect(status().isBadRequest());
		deleteFile(path).andExpect(status().isBadRequest());
	}

	@Test
	void doesNotDeleteOneKindAsTheOther() throws Exception {
		uploadImage("/" + folder, "a.png");

		deleteFile("/" + folder).andExpect(status().isNotFound());
		deleteFolder("/" + folder + "/a.png").andExpect(status().isNotFound());
	}
}
