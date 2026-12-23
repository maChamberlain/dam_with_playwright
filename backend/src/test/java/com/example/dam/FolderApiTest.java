package com.example.dam;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class FolderApiTest {

	@Autowired
	MockMvc mockMvc;

	/** The repository is shared by the tests, so every folder name is unique. */
	private final String name = "folder-" + UUID.randomUUID();

	private ResultActions create(String parent, String folderName) throws Exception {
		String body = """
				{"parent": "%s", "name": "%s"}""".formatted(parent, folderName);
		return mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON).content(body));
	}

	private ResultActions list(String parent) throws Exception {
		return mockMvc.perform(get("/api/folders").param("parent", parent));
	}

	@Test
	void createsAFolderAndListsIt() throws Exception {
		create("/", name)
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.name").value(name))
				.andExpect(jsonPath("$.path").value("/" + name));
		create("/" + name, "child")
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.path").value("/" + name + "/child"));

		list("/")
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.name == '%s')].path".formatted(name)).value("/" + name));
		list("/" + name)
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].name").value("child"));
	}
	@Test
	void rejectsADuplicateName() throws Exception {
		create("/", name).andExpect(status().isCreated());

		create("/", name)
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.detail").value("A folder with that name already exists"));
	}

	@Test
	void reportsAMissingParent() throws Exception {
		create("/" + name, "child").andExpect(status().isNotFound());
		list("/" + name)
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.detail").value("Folder not found"));
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "   ", ".", "..", "a/b", "a:b", "a[1]", "a|b", "a*b", " padded "})
	void rejectsInvalidNames(String invalid) throws Exception {
		create("/", invalid).andExpect(status().isBadRequest());
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "relative", "/..", "/../..", "/a//b", "/a/"})
	void rejectsInvalidParentPaths(String invalid) throws Exception {
		create(invalid, name).andExpect(status().isBadRequest());
		list(invalid).andExpect(status().isBadRequest());
	}

	@Test
	void rejectsMissingFields() throws Exception {
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest());
	}

	@Test
	void createsOnlyOneFolderWhenRequestsRace() throws Exception {
		try (var executor = Executors.newFixedThreadPool(8)) {
			for (int round = 0; round < 20; round++) {
				String contested = name + "-" + round;
				Callable<Integer> attempt = () -> create("/", contested).andReturn().getResponse().getStatus();

				List<Integer> statuses = new ArrayList<>();
				for (var result : executor.invokeAll(Collections.nCopies(8, attempt))) {
					statuses.add(result.get());
				}

				assertThat(statuses).containsOnly(201, 409).containsOnlyOnce(201);
			}
		}
	}
}
