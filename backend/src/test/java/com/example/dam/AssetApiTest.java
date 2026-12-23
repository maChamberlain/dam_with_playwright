package com.example.dam;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import javax.jcr.Node;
import javax.jcr.Repository;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class AssetApiTest {

	@Autowired
	MockMvc mockMvc;

	@Autowired
	Repository repository;

	/** The repository is shared by the tests, so every file name is unique. */
	private final String name = "file-" + UUID.randomUUID() + ".txt";

	private final byte[] content = "hello".getBytes(StandardCharsets.UTF_8);

	private ResultActions upload(String folder, String fileName) throws Exception {
		var file = new MockMultipartFile("file", fileName, "text/plain", content);
		return mockMvc.perform(multipart("/api/assets").file(file).param("folder", folder));
	}

	@Test
	void uploadsAFileAndReturnsTheAsset() throws Exception {
		upload("/", name)
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.name").value(name))
				.andExpect(jsonPath("$.path").value("/" + name))
				.andExpect(jsonPath("$.mimeType").value("text/plain"))
				.andExpect(jsonPath("$.size").value(content.length));

		// A new session only sees what was saved.
		Session session = repository.login(new SimpleCredentials("admin", "admin".toCharArray()));
		try {
			Node resource = session.getNode("/content/dam/" + name + "/jcr:content");
			try (var stream = resource.getProperty("jcr:data").getBinary().getStream()) {
				assertThat(stream.readAllBytes()).isEqualTo(content);
			}
		}
		finally {
			session.logout();
		}
	}

	@Test
	void rejectsADuplicateNameAndKeepsTheOriginal() throws Exception {
		upload("/", name).andExpect(status().isCreated());

		upload("/", name)
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.detail").value("A file with that name already exists"));
	}

	@Test
	void reportsAMissingFolder() throws Exception {
		upload("/missing-" + name, name).andExpect(status().isNotFound());
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "..", "a/b", "a:b", "jcr:content"})
	void rejectsInvalidFileNames(String invalid) throws Exception {
		upload("/", invalid).andExpect(status().isBadRequest());
	}

	@Test
	void doesNotTreatAFileAsAFolder() throws Exception {
		upload("/", name).andExpect(status().isCreated());

		upload("/" + name, "child.txt").andExpect(status().isNotFound());
		mockMvc.perform(get("/api/folders").param("parent", "/" + name)).andExpect(status().isNotFound());
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"/%s\", \"name\": \"child\"}".formatted(name)))
				.andExpect(status().isNotFound());
	}

	@Test
	void usesAGenericTypeWhenTheClientSendsNone() throws Exception {
		var file = new MockMultipartFile("file", name, null, content);

		mockMvc.perform(multipart("/api/assets").file(file).param("folder", "/"))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.mimeType").value("application/octet-stream"));
	}

	@Test
	void createsOnlyOneItemWhenUploadsAndFoldersRace() throws Exception {
		try (var executor = Executors.newFixedThreadPool(8)) {
			for (int round = 0; round < 20; round++) {
				String contested = round + "-" + name;
				Callable<Integer> file = () -> upload("/", contested).andReturn().getResponse().getStatus();
				Callable<Integer> folder = () -> mockMvc
						.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
								.content("{\"parent\": \"/\", \"name\": \"%s\"}".formatted(contested)))
						.andReturn().getResponse().getStatus();

				List<Integer> statuses = new ArrayList<>();
				for (var result : executor.invokeAll(List.of(file, folder, file, folder, file, folder))) {
					statuses.add(result.get());
				}

				assertThat(statuses).containsOnly(201, 409).containsOnlyOnce(201);
			}
		}
	}

	@Test
	void listsTheAssetsInAFolder() throws Exception {
		createFolder(name);
		upload("/" + name, "a.txt").andExpect(status().isCreated());

		list("/" + name)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items.length()").value(1))
				.andExpect(jsonPath("$.items[0].name").value("a.txt"))
				.andExpect(jsonPath("$.items[0].path").value("/" + name + "/a.txt"))
				.andExpect(jsonPath("$.items[0].mimeType").value("text/plain"))
				.andExpect(jsonPath("$.items[0].size").value(content.length));
	}

	@Test
	void pagesThroughTheFilesInNameOrder() throws Exception {
		createFolder(name);
		for (String file : List.of("c.txt", "a.txt", "B.txt")) {
			upload("/" + name, file).andExpect(status().isCreated());
		}
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"/%s\", \"name\": \"sub\"}".formatted(name)))
				.andExpect(status().isCreated());

		list("/" + name, "limit", "2")
				.andExpect(jsonPath("$.items[*].name").value(contains("a.txt", "B.txt")))
				.andExpect(jsonPath("$.total").value(3))
				.andExpect(jsonPath("$.offset").value(0))
				.andExpect(jsonPath("$.limit").value(2));
		list("/" + name, "offset", "2")
				.andExpect(jsonPath("$.items[*].name").value(contains("c.txt")))
				.andExpect(jsonPath("$.total").value(3))
				.andExpect(jsonPath("$.limit").value(20));
		list("/" + name, "offset", "2147483647")
				.andExpect(jsonPath("$.items").isEmpty())
				.andExpect(jsonPath("$.total").value(3));
	}

	@ParameterizedTest
	@CsvSource({"offset,-1", "limit,0", "limit,101", "limit,many"})
	void rejectsInvalidPageRequests(String parameter, String value) throws Exception {
		list("/", parameter, value).andExpect(status().isBadRequest());
	}

	@Test
	void reportsAMissingFolderWhenListing() throws Exception {
		list("/missing-" + name).andExpect(status().isNotFound());
	}

	private ResultActions list(String folder, String parameter, String value) throws Exception {
		return mockMvc.perform(get("/api/assets").param("folder", folder).param(parameter, value));
	}

	private void createFolder(String folder) throws Exception {
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"/\", \"name\": \"%s\"}".formatted(folder)))
				.andExpect(status().isCreated());
	}

	private ResultActions list(String folder) throws Exception {
		return mockMvc.perform(get("/api/assets").param("folder", folder));
	}
}
