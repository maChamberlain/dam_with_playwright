package com.example.dam;

import javax.jcr.query.Query;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import static org.assertj.core.api.Assertions.assertThat;

/** How a search runs cannot be seen through the API. What it finds is tested in e2e/tests/api. */
@SpringBootTest
class SearchIndexTest {

	@Autowired
	DamContent content;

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
	void searchesAttachmentsThroughTheFullTextIndex() throws Exception {
		String plan = content.inSession(session -> {
			var query = session.getWorkspace().getQueryManager()
					.createQuery("explain " + DamContent.SEARCH_ATTACHMENTS, Query.JCR_SQL2);
			query.bindValue("words", session.getValueFactory().createValue("x*"));
			return query.execute().getRows().nextRow().getValue("plan").getString();
		});

		assertThat(plan).contains("attachmentText").doesNotContain("traverse").doesNotContain("nodeType");
	}

	@Test
	void findsPermissionsWithoutWalkingTheRepository() throws Exception {
		String plan = content.inSession(session -> session.getWorkspace().getQueryManager()
				.createQuery("explain " + Access.SETTINGS, Query.JCR_SQL2)
				.execute().getRows().nextRow().getValue("plan").getString());

		assertThat(plan).contains("nodeType").doesNotContain("traverse");
	}
}
