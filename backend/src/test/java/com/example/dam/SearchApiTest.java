package com.example.dam;

import java.util.UUID;

import javax.jcr.query.Query;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SearchApiTest {

	@Autowired
	MockMvc mockMvc;

	@Autowired
	DamContent content;

	/** In every name a test searches for, so that tests do not find each other's files. */
	private final String unique = UUID.randomUUID().toString().substring(0, 8);

	private final String top = "/search-" + UUID.randomUUID();

	@BeforeEach
	void createTheFolders() throws Exception {
		createFolder("/", top.substring(1));
		createFolder(top, "inner");
	}

	private void createFolder(String parent, String name) throws Exception {
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"%s\", \"name\": \"%s\"}".formatted(parent, name)))
				.andExpect(status().isCreated());
	}

	private void upload(String folder, String name) throws Exception {
		var file = new MockMultipartFile("file", name, "text/plain", "hello".getBytes());
		mockMvc.perform(multipart("/api/assets").file(file).param("folder", folder)).andExpect(status().isCreated());
	}

	private void describe(String path, String title, String description, String tag) throws Exception {
		mockMvc.perform(put("/api/assets/metadata").param("path", path).contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\": \"%s\", \"description\": \"%s\", \"tags\": [\"other\", \"%s\"]}"
						.formatted(title, description, tag)))
				.andExpect(status().isOk());
	}

	private ResultActions search(String term) throws Exception {
		return mockMvc.perform(get("/api/assets/search").param("q", term));
	}

	@Test
	void findsFilesInEveryFolderByPartOfTheirNameIgnoringCase() throws Exception {
		upload(top, "Logo-" + unique + ".txt");
		upload(top + "/inner", "old-logo-" + unique.toUpperCase() + ".txt");
		upload(top, "unrelated.txt");

		search("LOGO-" + unique)
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.total").value(2))
				.andExpect(jsonPath("$.items[*].path").value(contains(top + "/Logo-" + unique + ".txt",
						top + "/inner/old-logo-" + unique.toUpperCase() + ".txt")));
	}

	@Test
	void findsFilesByTitleOrTagButNotDescription() throws Exception {
		upload(top, "a.txt");
		upload(top, "b.txt");
		upload(top, "c.txt");
		describe(top + "/a.txt", "The " + unique + " Title", "", "x");
		describe(top + "/b.txt", "", "", "Tag-" + unique);
		describe(top + "/c.txt", "", "about " + unique, "x");

		search(unique.toUpperCase())
				.andExpect(jsonPath("$.items[*].name").value(contains("a.txt", "b.txt")));
	}

	@Test
	void treatsWildcardsAsOrdinaryText() throws Exception {
		upload(top, unique + "_100%.txt");
		upload(top, unique + "x1000.txt");

		search(unique + "_100%").andExpect(jsonPath("$.items[*].name").value(contains(unique + "_100%.txt")));
		search(unique + "\\").andExpect(jsonPath("$.items").value(empty()));
	}

	@Test
	void findsOnlyFiles() throws Exception {
		createFolder(top, "folder-" + unique);

		search(unique).andExpect(jsonPath("$.total").value(0));
	}

	@Test
	void pagesThroughTheResults() throws Exception {
		for (String name : new String[] {"c", "a", "b"}) {
			upload(top, name + "-" + unique + ".txt");
		}

		mockMvc.perform(get("/api/assets/search").param("q", unique).param("offset", "1").param("limit", "1"))
				.andExpect(jsonPath("$.total").value(3))
				.andExpect(jsonPath("$.offset").value(1))
				.andExpect(jsonPath("$.limit").value(1))
				.andExpect(jsonPath("$.items[*].name").value(contains("b-" + unique + ".txt")));
		mockMvc.perform(get("/api/assets/search").param("q", unique).param("limit", "101"))
				.andExpect(status().isBadRequest());
	}

	@Test
	void usesAnIndexInsteadOfWalkingTheRepository() throws Exception {
		String plan = content.inSession(session -> {
			var query = session.getWorkspace().getQueryManager()
					.createQuery("explain " + DamContent.SEARCH, Query.JCR_SQL2);
			query.bindValue("pattern", session.getValueFactory().createValue("%x%"));
			return query.execute().getRows().nextRow().getValue("plan").getString();
		});

		assertThat(plan).contains("nodeType").doesNotContain("traverse");
	}

	@Test
	void refusesABlankSearch() throws Exception {
		search("  ").andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.detail").value("Enter something to search for"));
	}
}
