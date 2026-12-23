package com.example.dam;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class MetadataApiTest {

	@Autowired
	MockMvc mockMvc;

	private final String folder = "meta-" + UUID.randomUUID();

	private final String path = "/" + folder + "/a.txt";

	@BeforeEach
	void uploadAFile() throws Exception {
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"/\", \"name\": \"%s\"}".formatted(folder)))
				.andExpect(status().isCreated());
		var file = new MockMultipartFile("file", "a.txt", "text/plain", "hi".getBytes(StandardCharsets.UTF_8));
		mockMvc.perform(multipart("/api/assets").file(file).param("folder", "/" + folder))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.title").value(""))
				.andExpect(jsonPath("$.description").value(""))
				.andExpect(jsonPath("$.tags").isEmpty());
	}

	private ResultActions save(String target, String json) throws Exception {
		return mockMvc.perform(put("/api/assets/metadata").param("path", target)
				.contentType(MediaType.APPLICATION_JSON).content(json));
	}

	private ResultActions list() throws Exception {
		return mockMvc.perform(get("/api/assets").param("folder", "/" + folder));
	}

	@Test
	void savesTheTitleDescriptionAndTags() throws Exception {
		save(path, """
				{"title": " Logo ", "description": "Main logo", "tags": ["brand", " print ", "Brand"]}
				""")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.path").value(path))
				.andExpect(jsonPath("$.title").value("Logo"));

		list().andExpect(jsonPath("$.items[0].title").value("Logo"))
				.andExpect(jsonPath("$.items[0].description").value("Main logo"))
				.andExpect(jsonPath("$.items[0].tags").value(contains("brand", "print")));
	}

	@Test
	void replacesAllTheMetadataSoLeftOutFieldsAreCleared() throws Exception {
		save(path, """
				{"title": "Logo", "description": "Main logo", "tags": ["brand"]}
				""").andExpect(status().isOk());

		save(path, "{\"title\": \"New\"}").andExpect(status().isOk());

		list().andExpect(jsonPath("$.items[0].title").value("New"))
				.andExpect(jsonPath("$.items[0].description").value(""))
				.andExpect(jsonPath("$.items[0].tags").isEmpty());
	}

	static String[] invalidBodies() {
		String manyTags = IntStream.range(0, 21).mapToObj(number -> "\"t" + number + "\"")
				.collect(Collectors.joining(","));
		return new String[] {
				"{\"title\": \"%s\"}".formatted("x".repeat(201)),
				"{\"description\": \"%s\"}".formatted("x".repeat(2001)),
				"{\"tags\": [\"%s\"]}".formatted("x".repeat(51)),
				"{\"tags\": [%s]}".formatted(manyTags),
				"{\"tags\": [\" \"]}",
				"{\"tags\": [null]}",
				"{\"tags\": [\"a,b\"]}",
				"{\"tags\": \"brand\"}",
				"not json",
		};
	}

	@ParameterizedTest
	@MethodSource("invalidBodies")
	void rejectsInvalidMetadataAndKeepsWhatWasThere(String body) throws Exception {
		save(path, "{\"title\": \"Logo\"}").andExpect(status().isOk());

		save(path, body).andExpect(status().isBadRequest());

		list().andExpect(jsonPath("$.items[0].title").value("Logo"));
	}

	@Test
	void onlyEditsFiles() throws Exception {
		save("/" + folder, "{}").andExpect(status().isNotFound());
		save(path + "x", "{}").andExpect(status().isNotFound());
		save("a.txt", "{}").andExpect(status().isBadRequest());
		save("/" + folder + "/../a.txt", "{}").andExpect(status().isBadRequest());
	}
}
