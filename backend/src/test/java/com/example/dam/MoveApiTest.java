package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.util.UUID;

import javax.imageio.ImageIO;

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

import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MoveApiTest {

	@Autowired
	MockMvc mockMvc;

	private final String folder = "move-" + UUID.randomUUID();

	private final String top = "/" + folder;

	@BeforeEach
	void createTheFolders() throws Exception {
		createFolder("/", folder);
		createFolder(top, "inner");
	}

	private void createFolder(String parent, String name) throws Exception {
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"%s\", \"name\": \"%s\"}".formatted(parent, name)))
				.andExpect(status().isCreated());
	}

	/** Uploads an image and waits for its thumbnail. */
	private void uploadImage(String target, String name) throws Exception {
		var bytes = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB), "png", bytes);
		var file = new MockMultipartFile("file", name, "image/png", bytes.toByteArray());
		mockMvc.perform(multipart("/api/assets").file(file).param("folder", target)).andExpect(status().isCreated());
		await().atMost(Duration.ofSeconds(10))
				.untilAsserted(() -> mockMvc.perform(get("/api/assets").param("folder", target))
						.andExpect(jsonPath("$.items[?(@.name == '%s')].thumbnail".formatted(name)).value("ready")));
	}

	private ResultActions move(String kind, String path, String target, String name) throws Exception {
		return mockMvc.perform(post("/api/" + kind + "/move").param("path", path)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"folder\": \"%s\", \"name\": \"%s\"}".formatted(target, name)));
	}

	private void expectThumbnail(String path) throws Exception {
		mockMvc.perform(get("/api/assets/thumbnail").param("path", path)).andExpect(status().isOk());
	}

	@Test
	void renamesAndMovesAFileKeepingItsDetailsAndThumbnail() throws Exception {
		uploadImage(top, "a.png");
		mockMvc.perform(put("/api/assets/metadata").param("path", top + "/a.png")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\": \"Team\", \"description\": \"\", \"tags\": [\"brand\"]}"))
				.andExpect(status().isOk());

		move("assets", top + "/a.png", top + "/inner", "b.png")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.path").value(top + "/inner/b.png"))
				.andExpect(jsonPath("$.name").value("b.png"))
				.andExpect(jsonPath("$.title").value("Team"))
				.andExpect(jsonPath("$.tags[0]").value("brand"))
				.andExpect(jsonPath("$.thumbnail").value("ready"));

		expectThumbnail(top + "/inner/b.png");
		mockMvc.perform(get("/api/assets").param("folder", top)).andExpect(jsonPath("$.total").value(0));
		mockMvc.perform(get("/api/assets").param("folder", top + "/inner"))
				.andExpect(jsonPath("$.items[0].name").value("b.png"));
	}

	private void expectRefusal(ResultActions result, int code, String detail) throws Exception {
		result.andExpect(status().is(code)).andExpect(jsonPath("$.detail").value(detail));
	}

	@Test
	void neverOverwrites() throws Exception {
		uploadImage(top, "a.png");
		uploadImage(top, "b.png");
		createFolder(top + "/inner", "inner");

		expectRefusal(move("assets", top + "/a.png", top, "b.png"), 409, "A file with that name already exists");
		expectRefusal(move("assets", top + "/a.png", top, "inner"), 409, "A folder with that name already exists");
		expectRefusal(move("folders", top + "/inner", top, "a.png"), 409, "A file with that name already exists");

		mockMvc.perform(get("/api/assets").param("folder", top)).andExpect(jsonPath("$.total").value(2));
	}

	@Test
	void leavesAFileThatStaysWhereItIs() throws Exception {
		uploadImage(top, "a.png");

		move("assets", top + "/a.png", top, "a.png")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.path").value(top + "/a.png"));
	}

	@ParameterizedTest
	@ValueSource(strings = {"", " b.png", "..", "b/c", "b:c"})
	void refusesABadName(String name) throws Exception {
		uploadImage(top, "a.png");

		move("assets", top + "/a.png", top, name).andExpect(status().isBadRequest());
	}

	@Test
	void refusesAMissingFileOrDestination() throws Exception {
		uploadImage(top, "a.png");

		expectRefusal(move("assets", top + "/no.png", top, "b.png"), 404, "File not found");
		expectRefusal(move("assets", top + "/a.png", top + "/nowhere", "a.png"), 404, "Folder not found");
		move("assets", top + "/a.png", top + "/..", "a.png").andExpect(status().isBadRequest());
		mockMvc.perform(post("/api/assets/move").param("path", top + "/a.png")
				.contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest());
	}

	@Test
	void renamesAndMovesAFolderWithItsContents() throws Exception {
		createFolder(top, "other");
		uploadImage(top + "/inner", "a.png");

		move("folders", top + "/inner", top + "/other", "renamed")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.name").value("renamed"))
				.andExpect(jsonPath("$.path").value(top + "/other/renamed"));

		expectThumbnail(top + "/other/renamed/a.png");
		mockMvc.perform(get("/api/assets").param("folder", top + "/inner")).andExpect(status().isNotFound());
	}

	@Test
	void doesNotMoveAFolderIntoItself() throws Exception {
		createFolder(top + "/inner", "deeper");

		for (String target : new String[] {top, top + "/inner", top + "/inner/deeper"}) {
			expectRefusal(move("folders", top, target, "x"), 400, "A folder cannot be moved into itself");
		}
		// A name that only starts the same way is a different folder.
		createFolder(top, "inner2");
		move("folders", top + "/inner", top + "/inner2", "inner").andExpect(status().isOk());
	}

	@Test
	void keepsTheTopFolderPut() throws Exception {
		expectRefusal(move("folders", "/", top, "x"), 400, "The top folder cannot be moved");
	}
}
